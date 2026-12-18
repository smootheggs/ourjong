package app.ourjong

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.Person
import androidx.core.content.ContextCompat
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat

/**
 * A game in a bubble (Android's conversation bubbles): a small round button over other apps that
 * opens the table in a small window, and closes it again, without leaving what you were doing.
 *
 * Android shows bubbles only for conversation notifications, so the bubble is a notification in a
 * channel of its own, tied to a long-lived shortcut, with BubbleActivity inside. It needs the
 * notification permission (asked for the first time a game is bubbled, Android 13+) and bubbles
 * switched on for the app (Settings › Notifications › Bubbles; settings() opens that page).
 */
object Bubbles {
    private const val CHANNEL = "table_bubble"
    private const val SHORTCUT = "table"
    private const val NOTIFICATION = 7001
    private const val ASK = 7002

    /** Puts the table in a bubble. "ok", "asking", "blocked" or "unsupported" (see Table.BubbleBridge). */
    fun open(activity: ComponentActivity, title: String): String {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return "unsupported"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(activity, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            activity.runOnUiThread { ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.POST_NOTIFICATIONS), ASK) }
            return "asking"
        }
        val context = activity.applicationContext
        val manager = context.getSystemService(NotificationManager::class.java)
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return "blocked"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && manager.bubblePreference == NotificationManager.BUBBLE_PREFERENCE_NONE) return "blocked"
        return try {
            post(context, manager, title)
            "ok"
        } catch (e: Exception) {
            "unsupported"
        }
    }

    private fun post(context: Context, manager: NotificationManager, title: String) {
        val channel = NotificationChannel(CHANNEL, "Game in a bubble", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "Keeps a game in progress in a bubble over other apps"
            setAllowBubbles(true)
            setShowBadge(false)
        }
        manager.createNotificationChannel(channel)

        val icon = IconCompat.createWithResource(context, R.mipmap.ic_launcher)
        val me = Person.Builder().setName("SlothLynx").setIcon(icon).setImportant(true).build()
        val shortcut = ShortcutInfoCompat.Builder(context, SHORTCUT)
            .setLongLived(true)
            .setShortLabel("SlothLynx")
            .setIcon(icon)
            .setPerson(me)
            .setIntent(Intent(context, MainActivity::class.java).setAction(Intent.ACTION_MAIN))
            .build()
        ShortcutManagerCompat.pushDynamicShortcut(context, shortcut)

        // A bubble's intent must be mutable (Android fills in the bubble's own details).
        val bubbleIntent = PendingIntent.getActivity(
            context,
            0,
            Intent(context, BubbleActivity::class.java).setAction(Intent.ACTION_VIEW),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE,
        )
        val bubble = NotificationCompat.BubbleMetadata.Builder(bubbleIntent, icon)
            .setDesiredHeight(640)
            .setAutoExpandBubble(true)
            .setSuppressNotification(true)
            .build()
        val style = NotificationCompat.MessagingStyle(me)
            .setConversationTitle(title)
            .addMessage("Your game is in a bubble. Tap it to play, drag it away to close it.", System.currentTimeMillis(), me)
        val notification = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_table)
            .setContentTitle(title)
            .setContentText("Tap to play")
            .setShortcutId(SHORTCUT)
            .setBubbleMetadata(bubble)
            .setStyle(style)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setContentIntent(bubbleIntent)
            .setOnlyAlertOnce(true)
            .build()
        manager.notify(NOTIFICATION, notification)
    }

    /** Takes the bubble away. */
    fun close(context: Context) {
        context.getSystemService(NotificationManager::class.java).cancel(NOTIFICATION)
    }

    /** The app's bubble switch (or its notification settings, where there is no such page). */
    fun openSettings(activity: ComponentActivity) {
        val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Intent(Settings.ACTION_APP_NOTIFICATION_BUBBLE_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName)
        } else {
            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName)
        }
        runCatching { activity.startActivity(intent) }
    }
}
