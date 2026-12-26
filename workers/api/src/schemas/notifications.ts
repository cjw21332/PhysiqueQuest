// Worker copies of backend ReminderDto, NotificationReadDto and ClearNotificationsDto.
import { r, type Schema } from '../http/validate';

export const Reminder: Schema = {
  enabled: { rules: [r.isBoolean()] },
  hour: { rules: [r.isInt(), r.min(0), r.max(23)] },
  minute: { rules: [r.isInt(), r.min(0), r.max(59)] },
  timezone: { rules: [r.isString(), r.maxLength(100)] },
};
export const NotificationRead: Schema = { unread: { rules: [r.isBoolean()] } };
export const ClearNotifications: Schema = { ids: { rules: [r.isArray(), r.arrayMinSize(1), r.arrayMaxSize(1000), r.each(r.isString()), r.each(r.maxLength(200))] } };
