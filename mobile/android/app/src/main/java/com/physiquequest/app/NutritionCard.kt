package com.physiquequest.app

import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.graphics.Paint
import android.graphics.Typeface
import android.os.Build
import android.text.SpannableString
import android.text.style.StyleSpan
import android.util.Log
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import androidx.annotation.RequiresApi
import org.json.JSONObject
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Today's calories, protein, carbs and fats, readable while the card is closed. [NoticesReceiver] calls this every time the card is shown. */
object NutritionCard {
  const val ID = "nutrition-today" // NUTRITION_ID in mobile/notices.mjs
  private val KEYS = listOf("calories", "protein", "carbs", "fats")
  private val NAMES = listOf("Calories", "Protein", "Carbs", "Fats")
  private val NUMBERS = listOf(R.id.calories, R.id.protein, R.id.carbs, R.id.fats)
  private val GAUGES = listOf(R.id.dial, R.id.protein_level, R.id.carbs_level, R.id.fats_level)
  private val UNITS = listOf(R.id.protein_unit, R.id.carbs_unit, R.id.fats_unit)
  private val LABELS = listOf(R.id.protein_name, R.id.carbs_name, R.id.fats_name)
  private val MACROS = 1..3
  /** The closed card cannot grow, so its text stops here. The open card follows any text size. */
  private const val LARGEST = 1.3f

  /** Dresses the library's plain notification. If anything is unexpected the plain one stays: a card must never stop the app. */
  fun draw(context: Context, plain: Notification, data: JSONObject?): Notification = try {
    build(context, plain, Day(data!!))
  } catch (error: Exception) {
    Log.e("PhysiqueQuest", "The nutrition card could not be drawn", error)
    plain
  }

  /** The numbers to show. Once the day has changed its totals are unknown until the app opens, so the card shows the targets and never a zero. */
  private class Day(data: JSONObject) {
    val known = data.getString("day") == SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
    val partial = known && data.getBoolean("partial")
    val goals = KEYS.map { data.getJSONObject("targets").getInt(it) }
    val shown = if (known) KEYS.map { data.getInt(it) } else goals
    val eaten = if (known) shown else shown.map { 0 }

    /** Eaten numbers are bold; targets are not. */
    fun number(i: Int): CharSequence = show(shown[i]) + if (partial && i > 0) "+" else ""
    fun styled(i: Int): CharSequence = if (known) SpannableString(number(i)).apply { setSpan(StyleSpan(Typeface.BOLD), 0, length, 0) } else number(i)

    val title: CharSequence = SpannableString(if (known) "${if (partial) "At least " else ""}${show(shown[0])} of ${show(goals[0])} kcal" else "Today's targets: ${show(goals[0])} kcal").apply {
      val at = indexOf(show(shown[0]))
      setSpan(StyleSpan(Typeface.BOLD), at, at + show(shown[0]).length, 0)
    }
    val text = MACROS.joinToString(" · ") { "${NAMES[it]} ${number(it)}" } + " g"
    val spoken = if (known) "${if (partial) "At least " else ""}${show(shown[0])} of ${show(goals[0])} calories. " + MACROS.joinToString(". ") { "${NAMES[it]} ${show(shown[it])} of ${show(goals[it])} grams" }
      else "Today's targets. ${show(goals[0])} calories. " + MACROS.joinToString(". ") { "${NAMES[it]} ${show(goals[it])} grams" }
  }

  private fun show(value: Int) = NumberFormat.getIntegerInstance(Locale.US).format(value)

  private fun build(context: Context, plain: Notification, day: Day): Notification {
    val card = Notification.Builder.recoverBuilder(context, plain)
      .setContentTitle(day.title).setContentText(day.text).setSubText(null)
      .setVisibility(Notification.VISIBILITY_PUBLIC) // turned on by the person, who was told that anyone holding the phone can read it
      .setOnlyAlertOnce(true).setShowWhen(false)
      .setLocalOnly(true) // a watch must not buzz at every meal
      .setGroup(ID) // alone: bundled with our other alerts, a phone shrinks it to a dot
    if (Build.VERSION.SDK_INT >= 26) card.setGroupAlertBehavior(Notification.GROUP_ALERT_ALL)
    card.extras.remove(Notification.EXTRA_BIG_TEXT) // the library's copy of its plain words, which may be older than the numbers
    // Android 16 and newer keep a live update open by themselves, first in the list. Samsung allows ours but shows it as an ordinary card, so it gets the drawn one.
    if (Build.VERSION.SDK_INT >= 36 && !Build.MANUFACTURER.equals("samsung", true) && context.getSystemService(NotificationManager::class.java).canPostPromotedNotifications()) {
      card.extras.putBoolean("android.requestPromotedOngoing", true) // by name: some Android 16 phones lack the builder's method
      card.setShortCriticalText(if (day.known) show(day.shown[0]) else "") // beside the clock while another app is open
      card.setStyle(if (Build.VERSION.SDK_INT >= 37) metrics(day) else calorieBar(context, day))
    } else {
      card.setCustomContentView(closed(context, day)).setCustomBigContentView(open(context, day)).setStyle(Notification.DecoratedCustomViewStyle())
    }
    return card.build()
  }

  /** Room for three, so calories are the title. */
  @RequiresApi(37) private fun metrics(day: Day) = Notification.MetricStyle().apply {
    for (i in MACROS) addMetric(Notification.Metric(Notification.Metric.FixedText(day.number(i), "g"), NAMES[i]))
  }

  @RequiresApi(36) private fun calorieBar(context: Context, day: Day) = Notification.ProgressStyle()
    .setProgressSegments(listOf(Notification.ProgressStyle.Segment(day.goals[0]).setColor(context.getColor(R.color.card_green))))
    .setProgress(minOf(day.eaten[0], day.goals[0]))

  /** The width of a text in dp. */
  private fun wide(text: CharSequence, size: Float, bold: Boolean = false) = Paint().apply { textSize = size * 10; typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT }.measureText(text.toString()) / 10

  /** The upright width: a card posted while the phone lies on its side is read on an upright lock screen. */
  private fun screen(context: Context) = context.resources.configuration.run { minOf(screenWidthDp, smallestScreenWidthDp) }

  private fun RemoteViews.size(ids: List<Int>, dp: Float) = ids.forEach { setTextViewTextSize(it, TypedValue.COMPLEX_UNIT_DIP, dp) }

  private fun views(context: Context, layout: Int, day: Day) = RemoteViews(context.packageName, layout).apply {
    setContentDescription(R.id.card, day.spoken)
    size(listOf(R.id.kcal), 11 * context.resources.configuration.fontScale.coerceAtMost(LARGEST)) // the dial stays 48dp
    for (i in KEYS.indices) {
      setProgressBar(GAUGES[i], day.goals[i], day.eaten[i], false)
      setTextViewText(NUMBERS[i], day.styled(i))
    }
  }

  private fun closed(context: Context, day: Day) = views(context, R.layout.nutrition_closed, day).apply {
    val scale = context.resources.configuration.fontScale.coerceAtMost(LARGEST)
    val small = 12 * scale
    // What the numbers need, in dp. The small gauges give way first, then the dial, never a number.
    val figure = wide(show(day.shown[0]), 18 * scale, true)
    val macros = NAMES.drop(1).maxOf { wide(it, small) } + 8 + MACROS.maxOf { wide(day.number(it), small, true) }
    var spare = screen(context) - (if (Build.VERSION.SDK_INT >= 36) 164 else 140) - 8 - figure - macros // less the phone's own icon, arrow and margins
    val dial = spare >= 58
    if (dial) spare -= 58 else setViewVisibility(R.id.dial_box, View.GONE)
    val gauges = 12 + wide("g", small)
    if (spare >= gauges) spare -= gauges else for (id in GAUGES.drop(1) + UNITS) setViewVisibility(id, View.GONE)
    // The dial names the unit. Without it the words do, if they fit.
    fun words(long: String, short: String) = if (!dial && wide(long, small) <= figure + spare) long else short
    if (day.known && !day.partial) setTextViewText(R.id.below, words("of ${show(day.goals[0])} kcal", "of ${show(day.goals[0])}")) else {
      setTextViewText(R.id.above, if (day.known) words("kcal, at least", "At least") else words("kcal target", "Targets"))
      setTextViewText(R.id.calories_low, day.styled(0))
      for (id in listOf(R.id.above, R.id.calories_low)) setViewVisibility(id, View.VISIBLE)
      for (id in listOf(R.id.below, R.id.calories)) setViewVisibility(id, View.GONE)
    }
    // Always in dp: text made larger after the card was posted must not push its rows into each other.
    size(listOf(R.id.above, R.id.below) + LABELS + NUMBERS.drop(1) + UNITS, small)
    // Three lines of 14 in 48dp: what is left over goes above and below them.
    val edge = ((48 - 42 * scale) / 2 * context.resources.displayMetrics.density).toInt().coerceAtLeast(0)
    setViewPadding(R.id.macros, 0, edge, 0, edge)
    setViewPadding(R.id.above, 0, edge, 0, 0)
    setViewPadding(R.id.below, 0, 0, 0, edge)
  }

  private fun open(context: Context, day: Day) = views(context, R.layout.nutrition_open, day).apply {
    val goal = if (day.known) "of ${show(day.goals[0])}" else ""
    val goals = MACROS.map { if (day.known) "of ${show(day.goals[it])} g" else "g" }
    setTextViewText(R.id.above, if (!day.known) "Today's targets" else if (day.partial) "Calories, at least" else "Calories")
    setTextViewText(R.id.below, goal)
    for (i in MACROS) setTextViewText(UNITS[i - 1], goals[i - 1])
    // The open card follows any text size. A row that would be cut on a small phone shrinks instead.
    val metrics = context.resources.displayMetrics
    fun sp(size: Float) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, size, metrics) / metrics.density
    val room = screen(context) - if (Build.VERSION.SDK_INT >= 36) 120 else 100
    val head = (room - 64) / (wide(show(day.shown[0]), sp(28f), true) + wide(goal, sp(14f)))
    if (head < 1) { size(listOf(R.id.calories), sp(28f) * head); size(listOf(R.id.below), sp(14f) * head) }
    val table = NAMES.drop(1).maxOf { wide(it, sp(13f)) } + MACROS.maxOf { wide(day.number(it), sp(13f), true) + wide(goals[it - 1], sp(13f)) }
    val spare = room - 27 - table
    if (spare < 0) size(LABELS + NUMBERS.drop(1) + UNITS, sp(13f) * (room - 27) / table)
    if (spare < 20) for (id in GAUGES.drop(1)) setViewVisibility(id, View.GONE) // too short to read as a bar
  }
}
