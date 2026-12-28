package com.physiquequest.app

import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.util.Log

/**
 * The sound of the intro (mobile/intro/sound.py). It is held in memory and started from the film's own position, so a plate is heard when
 * it lands, also on a phone that starts the film late. Silent and vibrate mean no sound, and it never plays over someone's music.
 * The files are plain 16-bit WAV under the name .pcm, because Android packs .wav uncompressed.
 * It has its own thread, so its last ring can die away after the intro has left. If anything fails the film simply plays without it.
 */
class IntroSound(private val context: Context) {
  private companion object {
    const val RATE = 48000; const val FRAME = 4; const val HEADER = 44
    /** What a phone takes to turn a started sound into air, in milliseconds. */
    const val DELAY = 40
  }
  private val thread = HandlerThread("intro-sound").apply { start() }
  private val own = Handler(thread.looper)
  private var open: AudioTrack? = null; private var leave: AudioTrack? = null
  private var ended = false

  init {
    own.post {
      try {
        val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        // Do Not Disturb also reports itself as a silent ringer, but it is about interruptions: Android lets media play in it, or mutes it itself.
        val disturb = (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).currentInterruptionFilter == NotificationManager.INTERRUPTION_FILTER_PRIORITY
        if ((audio.ringerMode == AudioManager.RINGER_MODE_NORMAL || disturb) && !audio.isMusicActive) { open = load(R.raw.intro_open); leave = load(R.raw.intro_leave) }
      } catch (error: Exception) { Log.w("PhysiqueQuest", "The intro plays without sound", error) }
    }
  }
  private fun load(file: Int): AudioTrack {
    val sound = context.resources.openRawResource(file).use { it.readBytes() }; val size = sound.size - HEADER
    val track = AudioTrack.Builder()
      .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
      .setAudioFormat(AudioFormat.Builder().setSampleRate(RATE).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).build())
      .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(size)
      // The usual path saves power by waiting; on the test phone it put every landing a tenth of a second late.
      .apply { if (Build.VERSION.SDK_INT >= 26) setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY) }.build()
    track.write(sound, HEADER, size)
    return track
  }
  /** `film` tells where the film is right now, in milliseconds; it is asked again at the last moment. */
  fun opens(film: () -> Int) = play({ open }, film)
  /** The way out into daylight. The first sound fades under it and both end by themselves. */
  fun leaves() { play({ leave }) { 0 }; own.post { fade(open, 600) }; own.postDelayed(::release, 2200) }
  private fun play(track: () -> AudioTrack?, from: () -> Int) = own.post {
    try { track()?.takeIf { !ended }?.apply { val at = from(); setPlaybackHeadPosition(((at + DELAY) * (RATE / 1000)).coerceIn(0, bufferSizeInFrames - 1)); play(); Log.d("PhysiqueQuest", "The intro is heard from $at ms") } } catch (error: Exception) { Log.w("PhysiqueQuest", "The intro plays without sound", error) }
  }
  /** Skipped, or the person left the app. */
  fun stop(over: Long) { own.post { ended = true; fade(open, over); fade(leave, over) }; own.postDelayed(::release, over + 40) }
  private fun fade(track: AudioTrack?, over: Long) {
    for (step in 1..10) own.postDelayed({ try { track?.setVolume((10 - step) / 10f) } catch (_: Exception) { } }, over * step / 10)
  }
  private fun release() {
    own.removeCallbacksAndMessages(null)
    for (track in listOf(open, leave)) try { track?.release() } catch (_: Exception) { }
    open = null; leave = null; thread.quitSafely()
  }
}
