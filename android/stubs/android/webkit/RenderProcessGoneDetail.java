package android.webkit;
// Compile-time stand-in for the Android 8 class; the real one is on the phone.
public abstract class RenderProcessGoneDetail {
    public abstract boolean didCrash();
    public abstract int rendererPriorityAtExit();
}
