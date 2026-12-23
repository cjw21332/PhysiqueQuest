package com.physiquequest.app

import android.content.Context
import android.content.Intent
import expo.modules.notifications.notifications.model.Notification
import expo.modules.notifications.notifications.model.NotificationBehaviorRecord
import expo.modules.notifications.service.NotificationsService
import expo.modules.notifications.service.delegates.ExpoPresentationDelegate
import expo.modules.notifications.service.interfaces.PresentationDelegate

/** The notification library's own receiver, except that today's nutrition is drawn by [NutritionCard] whenever it is shown: after a meal, at midnight and after a restart. */
class NoticesReceiver : NotificationsService() {
  override fun getPresentationDelegate(context: Context): PresentationDelegate = object : ExpoPresentationDelegate(context) {
    override suspend fun createNotification(notification: Notification, notificationBehavior: NotificationBehaviorRecord?): android.app.Notification {
      val plain = super.createNotification(notification, notificationBehavior)
      val request = notification.notificationRequest
      return if (request.identifier == NutritionCard.ID) NutritionCard.draw(context, plain, request.content.body) else plain
    }
  }

  override fun handleIntent(context: Context, intent: Intent) {
    // A new time zone or clock moves midnight and the check-in, and can change the day. The library throws on actions it does not know.
    if (intent.action == Intent.ACTION_TIMEZONE_CHANGED || intent.action == Intent.ACTION_TIME_CHANGED) onSetupScheduledNotifications(context, intent) else super.handleIntent(context, intent)
  }

  override fun onSetupScheduledNotifications(context: Context, intent: Intent) {
    super.onSetupScheduledNotifications(context, intent)
    // A restart empties the lock screen and an update can replace our layouts. The midnight request still holds the numbers, so the card comes straight back.
    // Shown directly: the library would drop it if the app is opening but its page is not listening yet.
    getSchedulingDelegate(context).getScheduledNotification(NutritionCard.ID)?.let { present(context, Notification(it)) }
  }
}
