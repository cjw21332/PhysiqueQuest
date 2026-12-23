package com.physiquequest.app

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Rect
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.provider.Settings
import android.util.Log
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import expo.modules.notifications.service.NotificationsService

/**
 * The 3D intro (mobile/intro), played from the first moment while the app loads underneath.
 *
 * The film: 0 to HOLD plays once and then stands still; GO to END leaves into the app's own background; LOOP to LOOP_END is the
 * medal with a breathing ring, shown only while the app is not ready. The film plays in its own layer, so a busy
 * start of the app cannot make it stutter. Whatever goes wrong, the overlay leaves: nobody may ever be locked out by an intro.
 */
@SuppressLint("ViewConstructor")
class IntroOverlay private constructor(private val activity: Activity) : FrameLayout(activity), SurfaceHolder.Callback {
  companion object {
    // Milliseconds, from mobile/intro/intro.py and finish.py.
    private const val HOLD = 2600; private const val GO = 2783; private const val END = 3217; private const val LOOP = 3717; private const val LOOP_END = 4717
    private val HITS = listOf(660, 940, 1200, 1980)
    private const val WIDTH = 1080f; private const val HEIGHT = 1920f; private const val SAFE_HEIGHT = 1350f
    private const val LONGEST_WAIT = 6000L; private const val LAST_RESORT = 14000L
    private val NIGHT = Color.rgb(11, 15, 21); private val DAY = Color.rgb(250, 247, 241)

    private var played = false
    private var current: IntroOverlay? = null
    private val waiting = mutableListOf<() -> Unit>()

    /** Plays only when the person opens the app from its icon, once per start of the process. A tapped alert goes straight to its page. */
    fun start(activity: Activity): Boolean {
      val why = errand(activity.intent) ?: if (still(activity)) "animations are off" else if (played) "it has played" else if (!BuildConfig.PQ_STANDALONE) "not the release app" else null
      if (why != null) { Log.i("PhysiqueQuest", "No intro: $why"); return false }
      played = true
      // Android 12 and newer fade their start screen out. The film begins with the same picture, so it is simply taken away.
      if (Build.VERSION.SDK_INT >= 31) activity.splashScreen.setOnExitAnimationListener { it.remove() }
      return try {
        current = IntroOverlay(activity).also { (activity.window.decorView as ViewGroup).addView(it, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)) }
        true
      } catch (error: Exception) { Log.e("PhysiqueQuest", "The intro could not start", error); current = null; false }
    }
    /** Why this opening should go straight to its page, or null when the person just tapped the icon. */
    private fun errand(intent: Intent?) = when {
      // An alert opens the app with the icon's own intent. Only what it carries tells the two apart.
      intent == null || listOf(NotificationsService.NOTIFICATION_RESPONSE_KEY, NotificationsService.TEXT_INPUT_NOTIFICATION_RESPONSE_KEY, NotificationsService.GOOGLE_MESSAGE_ID_KEY).any(intent::hasExtra) -> "opened by an alert"
      intent.action != Intent.ACTION_MAIN || !intent.hasCategory(Intent.CATEGORY_LAUNCHER) -> "opened by a link"
      else -> null
    }
    /**
     * Android reopens an app it had closed with the intent of the last time, and hands over the alert or link right after, before
     * anything is drawn. Returns whether an intro had to make way.
     */
    fun makeWay(intent: Intent?): Boolean {
      val why = errand(intent) ?: return false
      Log.i("PhysiqueQuest", "No intro: $why")
      return current?.leave(0) != null
    }
    /** People who switched animations off never see it. */
    private fun still(activity: Activity) = listOf(Settings.Global.ANIMATOR_DURATION_SCALE, Settings.Global.TRANSITION_ANIMATION_SCALE)
      .any { Settings.Global.getFloat(activity.contentResolver, it, 1f) == 0f }

    /** The app's first page is on screen. */
    fun appReady() = Handler(Looper.getMainLooper()).post { current?.ready = true }
    /** Runs once the intro is gone, or now if there is none. */
    fun whenDone(action: () -> Unit) = Handler(Looper.getMainLooper()).post { if (current == null) action() else waiting.add(action) }
  }

  @Volatile private var ready = false
  private var leaving = false; private var grown = false
  private val main = Handler(Looper.getMainLooper())
  private val worker = HandlerThread("intro").apply { start() }
  private val behind = Handler(worker.looper)
  private val film = SurfaceView(activity)
  private val poster = ImageView(activity).apply { setImageResource(R.drawable.intro_first); scaleType = ImageView.ScaleType.FIT_XY }
  /** The film ends in the dark on every side. These hide the seam even on a phone that shows its dark a little lighter. */
  private val edges = listOf(GradientDrawable.Orientation.LEFT_RIGHT, GradientDrawable.Orientation.RIGHT_LEFT, GradientDrawable.Orientation.TOP_BOTTOM, GradientDrawable.Orientation.BOTTOM_TOP)
    .map { way -> View(activity).apply { background = GradientDrawable(way, intArrayOf(NIGHT, Color.argb(0, 11, 15, 21))); visibility = GONE } }
  private val light = View(activity).apply { setBackgroundColor(DAY); alpha = 0f }
  private val skip = TextView(activity).apply {
    text = "Skip intro"; contentDescription = "Skip intro"; textSize = 16f; gravity = Gravity.CENTER
    setTextColor(Color.rgb(148, 163, 184)); setPadding(dp(20), 0, dp(20), 0); minHeight = dp(48); minimumWidth = dp(48)
    background = RippleDrawable(ColorStateList.valueOf(Color.argb(40, 255, 255, 255)), null, GradientDrawable().apply { cornerRadius = dp(24).toFloat(); setColor(Color.WHITE) })
    setOnClickListener { leave(160) }
  }
  private fun dp(size: Int) = (size * resources.displayMetrics.density).toInt()

  // Used on the worker only.
  private var player: MediaPlayer? = null
  private var seeking = false; private var looping = false; private var asked = false; private var going = false
  private var felt = 0; private var waitedSince = 0L

  init {
    setBackgroundColor(NIGHT); isClickable = true; importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES; contentDescription = "PhysiqueQuest"
    addView(film); addView(poster); edges.forEach(::addView)
    addView(light, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    addView(skip, LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or if (resources.displayMetrics.run { widthPixels > heightPixels }) Gravity.END else Gravity.CENTER_HORIZONTAL))
    ViewCompat.setOnApplyWindowInsetsListener(this) { _, insets ->
      (skip.layoutParams as LayoutParams).bottomMargin = insets.getInsets(WindowInsetsCompat.Type.systemBars()).bottom + dp(20); skip.requestLayout(); insets
    }
    WindowCompat.getInsetsController(activity.window, activity.window.decorView).isAppearanceLightStatusBars = false
    content()?.importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    film.holder.addCallback(this)
    main.postDelayed({ leave(200) }, LAST_RESORT)
  }
  override fun onAttachedToWindow() { super.onAttachedToWindow(); ViewCompat.requestApplyInsets(this) }
  private fun content() = activity.findViewById<View>(android.R.id.content)

  /** The film is as wide as the screen. On a wide screen it is as tall as its safe middle allows, and its sides melt into the dark. */
  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    super.onLayout(changed, left, top, right, bottom)
    val scale = minOf(width / WIDTH, height / SAFE_HEIGHT); val w = (WIDTH * scale).toInt(); val h = (HEIGHT * scale).toInt()
    val x = (width - w) / 2; val y = (height - h) / 2
    for (view in listOf(film, poster)) { view.measure(exactly(w), exactly(h)); view.layout(x, y, x + w, y + h) }
    val across = w / 7; val down = h / 10
    listOf(Rect(x, 0, x + across, height), Rect(x + w - across, 0, x + w, height), Rect(0, y, width, y + down), Rect(0, y + h - down, width, y + h)).forEachIndexed { i, r ->
      edges[i].visibility = if (!leaving && (if (i < 2) x > 0 else y > 0)) VISIBLE else GONE; edges[i].layout(r.left, r.top, r.right, r.bottom)
    }
    if (changed && !grown) { // the phone's start screen draws the medal 192dp wide; the film draws it at 8/15 of its own width
      grown = true; val from = dp(192) / (w * 8f / 15); poster.scaleX = from; poster.scaleY = from; poster.animate().scaleX(1f).scaleY(1f).setDuration(130).start()
    }
  }
  private fun exactly(size: Int) = MeasureSpec.makeMeasureSpec(size, MeasureSpec.EXACTLY)

  override fun surfaceCreated(holder: SurfaceHolder) { behind.post { play(holder) } }
  override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) = Unit
  override fun surfaceDestroyed(holder: SurfaceHolder) { leave(0) } // the person left the app: do not come back to an intro

  private fun play(holder: SurfaceHolder) {
    if (player != null) return
    try {
      val file = resources.openRawResourceFd(R.raw.intro)
      player = MediaPlayer().apply {
        setDataSource(file.fileDescriptor, file.startOffset, file.length); file.close()
        setDisplay(holder)
        setOnInfoListener { _, what, _ -> if (what == MediaPlayer.MEDIA_INFO_VIDEO_RENDERING_START) main.postDelayed({ poster.visibility = INVISIBLE }, 60); false }
        setOnSeekCompleteListener { seeking = false; it.start() }
        setOnErrorListener { _, what, extra -> failed(IllegalStateException("player $what $extra")); true }
        prepare(); start()
      }
      watch()
    } catch (error: Exception) { failed(error) }
  }

  /** Decides what comes next, many times a second and away from the busy main thread. */
  private fun watch() {
    val film = player ?: return
    try {
      val at = film.currentPosition
      if (!seeking) when {
        going -> if (at >= END - 70) { film.pause(); return }
        looping -> {
          if (!asked && (ready || System.currentTimeMillis() - waitedSince > LONGEST_WAIT)) { asked = true; main.post(::depart) }
          if (at >= LOOP_END - 40 || !film.isPlaying && !asked) jump(LOOP)
        }
        at >= HOLD + 20 -> { looping = true; waitedSince = System.currentTimeMillis(); if (ready) film.pause() else jump(LOOP) }
        felt < HITS.size && at >= HITS[felt] -> { val last = felt == HITS.lastIndex; felt++; main.post { performHapticFeedback(if (last) HapticFeedbackConstants.LONG_PRESS else HapticFeedbackConstants.KEYBOARD_TAP) } }
      }
      behind.postDelayed(::watch, 12)
    } catch (error: Exception) { failed(error) }
  }
  /** Stands still first, so a phone that seeks slowly never shows what comes after the cut. */
  private fun jump(to: Int) {
    seeking = true; player?.pause()
    if (Build.VERSION.SDK_INT >= 26) player?.seekTo(to.toLong(), MediaPlayer.SEEK_CLOSEST) else player?.seekTo(to)
  }
  /**
   * The dark around the film turns to day together with it. The app's first page can keep a phone too busy to draw for a moment, so the
   * film waits, breathing, until the frame that starts the light has really been drawn. The light has no callback on purpose: Android
   * then runs it on its render thread, free of stutter.
   */
  private fun depart() {
    if (leaving) return
    val together = Runnable { behind.post { going = true; jump(GO) }; main.postDelayed({ leave(180) }, 480) }
    skip.visibility = GONE
    light.animate().alpha(1f).setStartDelay(280).setDuration(170).start()
    if (Build.VERSION.SDK_INT >= 29) viewTreeObserver.registerFrameCommitCallback(together) else postOnAnimation { postOnAnimation(together) }
    invalidate()
  }
  /** Without a film the first picture stays until the app is ready. */
  private fun failed(error: Exception) {
    Log.e("PhysiqueQuest", "The intro stopped", error)
    main.post { poster.visibility = VISIBLE }
    val since = System.currentTimeMillis()
    behind.post(object : Runnable { override fun run() { if (ready || System.currentTimeMillis() - since > LONGEST_WAIT) main.post { leave(200) } else behind.postDelayed(this, 50) } })
  }

  private fun leave(fade: Long) {
    if (leaving) return
    leaving = true
    main.removeCallbacksAndMessages(null); behind.removeCallbacksAndMessages(null); light.animate().cancel()
    light.alpha = 1f; skip.visibility = GONE; poster.visibility = GONE; edges.forEach { it.visibility = GONE }
    if (fade > 0) film.visibility = INVISIBLE // a video does not fade with its window: some phones would show it as a box behind the fading light
    behind.post { try { player?.release() } catch (_: Exception) { }; player = null; worker.quitSafely() }
    val remove = { (parent as? ViewGroup)?.removeView(this); Unit }
    if (fade == 0L) main.post(remove) else animate().alpha(0f).setDuration(fade).withEndAction(remove).start()
  }
  /** The one place where the intro ends, also when Android takes the whole screen away. */
  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    leave(0); main.removeCallbacksAndMessages(null)
    content()?.importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_AUTO
    if (current === this) current = null
    waiting.toList().also { waiting.clear() }.forEach { it() }
  }
}
