package expo.modules.emergencyalarm

import android.Manifest
import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.telephony.SmsManager
import android.telephony.SubscriptionManager
import android.util.Log
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.PI
import kotlin.math.sin

/** Foreground workout alarm. Uses alarm volume independently of media/ringer volume. */
class EmergencyAlarmModule : Module() {
  private val handler = Handler(Looper.getMainLooper())
  private var track: AudioTrack? = null
  private var audio: AudioManager? = null
  private var previousVolume: Int? = null
  private val enforceVolume = object : Runnable {
    override fun run() {
      synchronized(this@EmergencyAlarmModule) {
        if (track == null) return
        maximizeVolume()
        handler.postDelayed(this, 500)
      }
    }
  }

  override fun definition() = ModuleDefinition {
    Name("EmergencyAlarm")
    Function("start") { startAlarm() }
    Function("stop") { stopAlarm() }
    Function("canText") { appContext.reactContext?.packageManager?.hasSystemFeature(PackageManager.FEATURE_TELEPHONY) == true }
    AsyncFunction("sendText") { number: String, message: String, promise: Promise -> sendText(number, message, promise) }
    OnDestroy { stopAlarm() }
  }

  /**
   * Texts one number from the phone's own SIM. Resolves "sent" once the network has accepted every part, "failed" when Android
   * says a part was not sent, and "unknown" when it never answers: that text may still have gone out, so it must not be repeated.
   */
  private fun sendText(number: String, message: String, promise: Promise) {
    val context = appContext.reactContext
    if (context == null || ContextCompat.checkSelfPermission(context, Manifest.permission.SEND_SMS) != PackageManager.PERMISSION_GRANTED) {
      promise.resolve("failed")
      return
    }
    val action = "${context.packageName}.EMERGENCY_TEXT_${System.nanoTime()}"
    var waiting = 0
    var failed = false
    var settled = false
    lateinit var receiver: BroadcastReceiver
    fun settle(result: String) {
      if (settled) return
      settled = true
      handler.removeCallbacksAndMessages(action)
      runCatching { context.unregisterReceiver(receiver) }
      promise.resolve(result)
    }
    receiver = object : BroadcastReceiver() {
      override fun onReceive(received: Context, intent: Intent) {
        if (resultCode != Activity.RESULT_OK) failed = true
        if (--waiting <= 0) settle(if (failed) "failed" else "sent")
      }
    }
    // Everything below runs on the main thread, where the receiver is called too.
    handler.post {
      try {
        ContextCompat.registerReceiver(context, receiver, IntentFilter(action), ContextCompat.RECEIVER_NOT_EXPORTED)
        val sms = smsManager(context)
        val parts = sms.divideMessage(message)
        waiting = parts.size
        val results = ArrayList(parts.indices.map { part ->
          PendingIntent.getBroadcast(context, part, Intent(action).setPackage(context.packageName), PendingIntent.FLAG_ONE_SHOT or PendingIntent.FLAG_IMMUTABLE)
        })
        handler.postAtTime({ settle(if (failed) "failed" else "unknown") }, action, SystemClock.uptimeMillis() + 60_000)
        sms.sendMultipartTextMessage(number, null, parts, results, null)
      } catch (error: Exception) {
        // The number and the message are personal: only the kind of error is logged.
        Log.e("EmergencyAlarm", "Emergency text could not be sent: ${error.javaClass.simpleName}")
        settle("failed")
      }
    }
  }

  /** With two SIMs and no default for texts, Android would ask which to use. Nobody may be there to answer. */
  private fun smsManager(context: Context): SmsManager {
    val id = listOf(SubscriptionManager.getDefaultSmsSubscriptionId(), SubscriptionManager.getDefaultVoiceSubscriptionId(), SubscriptionManager.getDefaultSubscriptionId())
      .firstOrNull { it != SubscriptionManager.INVALID_SUBSCRIPTION_ID }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val manager = context.getSystemService(SmsManager::class.java)
      return if (id == null) manager else manager.createForSubscriptionId(id)
    }
    @Suppress("DEPRECATION")
    return if (id == null) SmsManager.getDefault() else SmsManager.getSmsManagerForSubscriptionId(id)
  }

  private fun maximizeVolume() {
    val manager = audio ?: return
    try {
      manager.setStreamVolume(AudioManager.STREAM_ALARM, manager.getStreamMaxVolume(AudioManager.STREAM_ALARM), 0)
    } catch (error: SecurityException) {
      // Do not change Do Not Disturb or bypass the device's access policy.
      Log.w("EmergencyAlarm", "System policy prevents changing alarm volume", error)
    }
  }

  @Synchronized
  private fun startAlarm(): Boolean {
    if (track != null) return true
    val context = appContext.reactContext ?: return false
    val manager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    audio = manager
    previousVolume = manager.getStreamVolume(AudioManager.STREAM_ALARM)
    try {
      maximizeVolume()
      val sampleRate = 22050
      // One second of alternating tones; loop in the native audio engine.
      val samples = ShortArray(sampleRate) { index ->
        val frequency = if ((index / (sampleRate / 4)) % 2 == 0) 880.0 else 660.0
        (sin(2 * PI * frequency * index / sampleRate) * Short.MAX_VALUE).toInt().toShort()
      }
      val sound = AudioTrack.Builder()
        .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
        .setAudioFormat(AudioFormat.Builder().setSampleRate(sampleRate).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
        .setBufferSizeInBytes(samples.size * 2)
        .setTransferMode(AudioTrack.MODE_STATIC)
        .build()
      track = sound
      check(sound.write(samples, 0, samples.size) == samples.size)
      // MODE_STATIC becomes initialized only after its initial PCM data is written.
      check(sound.state == AudioTrack.STATE_INITIALIZED)
      check(sound.setLoopPoints(0, samples.size, -1) == AudioTrack.SUCCESS)
      sound.setVolume(1f)
      sound.play()
      handler.post(enforceVolume)
      return true
    } catch (error: Exception) {
      Log.e("EmergencyAlarm", "Native alarm could not start", error)
      stopAlarm()
      return false
    }
  }

  @Synchronized
  private fun stopAlarm() {
    handler.removeCallbacks(enforceVolume)
    val sound = track
    track = null
    try {
      sound?.pause()
    } finally {
      sound?.release()
      val volume = previousVolume
      previousVolume = null
      try {
        if (volume != null) audio?.setStreamVolume(AudioManager.STREAM_ALARM, volume, 0)
      } catch (error: SecurityException) {
        Log.w("EmergencyAlarm", "System policy prevents restoring alarm volume", error)
      } finally {
        audio = null
      }
    }
  }
}
