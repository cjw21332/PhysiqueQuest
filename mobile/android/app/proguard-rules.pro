# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# react-native-reanimated
-keep class com.swmansion.reanimated.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }

# Add any project specific keep options here:

# The pose tracker: MediaPipe calls its Java classes from native code and reads protobuf fields by name.
-keep class com.google.mediapipe.** { *; }
-keep class com.google.protobuf.** { *; }
# MediaPipe's logger finds its caller by looking for its own class on the call stack. Merged or inlined, it throws and the tracker crashes on start.
-keep class com.google.common.flogger.** { *; }
-dontwarn com.google.mediapipe.**
-dontwarn com.google.protobuf.**
-keep class expo.modules.mediapipepose.** { *; }

# Our own native code: the alarm, texts, lock screen card and intro are reached from JavaScript, the manifest and notifications.
-keep class com.physiquequest.app.** { *; }

# Left out of this build (see build.gradle).
-dontwarn com.google.mlkit.**
-dontwarn com.google.android.gms.**
-dontwarn androidx.camera.mlkit.**
-dontwarn javax.lang.model.**
-dontwarn com.google.auto.value.**
