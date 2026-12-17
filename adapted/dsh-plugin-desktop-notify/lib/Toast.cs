// Windows PowerShell 5.1 cannot subscribe to WinRT events itself. Keep the
// delegates alive in one helper, even after a banner goes to Action Center.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using Windows.Data.Xml.Dom;
using Windows.UI.Notifications;

public static class DesktopToast {
    const string AppId = "electron.app.DeepSeek Harness";
    static readonly Dictionary<string, ToastNotification> live = new Dictionary<string, ToastNotification>();

    static void Finish(string id, string result) {
        lock (live) {
            if (live.Remove(id)) Console.WriteLine(result + " " + id);
        }
    }

    static string Decode(string text) {
        return Encoding.UTF8.GetString(Convert.FromBase64String(text));
    }

    static ToastNotification Build(string id, string title, string body) {
        var xml = new XmlDocument();
        xml.LoadXml("<toast><visual><binding template=\"ToastGeneric\"><text/><text/></binding></visual><audio silent=\"true\"/></toast>");
        var text = xml.GetElementsByTagName("text");
        text[0].InnerText = title;
        text[1].InnerText = body;
        var toast = new ToastNotification(xml) {
            Tag = id, Group = "cecilylove-dsh", ExpirationTime = DateTimeOffset.Now.AddHours(1)
        };
        toast.Activated += (sender, args) => Finish(id, "clicked");
        toast.Failed += (sender, args) => Finish(id, "failed");
        toast.Dismissed += (sender, args) => {
            if (args.Reason != ToastDismissalReason.TimedOut) Finish(id, "closed");
        };
        return toast;
    }

    [DllImport("winmm.dll", CharSet = CharSet.Unicode)]
    static extern bool PlaySound(string file, IntPtr module, uint flags);

    static bool Chime(string code) {
        try {
            var name = code == "2" ? "pending.wav" : code == "3" ? "error.wav" : "complete.wav";
            var wav = Path.Combine(Path.GetDirectoryName(Environment.GetEnvironmentVariable("DSH_NOTIFY_SOURCE")), "..", "sounds", name);
            // SND_FILENAME | SND_NODEFAULT, synchronous: report the actual return value.
            return PlaySound(wav, IntPtr.Zero, 0x00020002);
        } catch { return false; }
    }

    public static void Run() {
        var notifier = ToastNotificationManager.CreateToastNotifier(AppId);
        string line;
        while ((line = Console.ReadLine()) != null) {
            var parts = line.Split(' ');
            var id = parts[1];
            if (parts[0] == "drop") {
                ToastNotification old;
                lock (live) {
                    if (!live.TryGetValue(id, out old)) continue;
                    live.Remove(id);
                }
                try { notifier.Hide(old); } catch { }
                continue;
            }
            try {
                var toast = Build(id, Decode(parts[3]), Decode(parts[4]));
                if (parts[0] == "probe") {
                    Console.WriteLine("probe " + id + " " + notifier.Setting + " " + Convert.ToBase64String(Encoding.UTF8.GetBytes(toast.Content.GetXml())));
                    continue;
                }
                if (notifier.Setting != NotificationSetting.Enabled) {
                    Console.WriteLine("disabled " + id);
                    continue;
                }
                lock (live) live[id] = toast;
                notifier.Show(toast);
            } catch {
                lock (live) live.Remove(id);
                Console.WriteLine("failed " + id);
                continue;
            }
            Console.WriteLine("posted " + id);
            if (parts[2] != "0") Console.WriteLine((Chime(parts[2]) ? "audio-ended " : "audio-failed ") + id);
        }
        lock (live) {
            foreach (var toast in new List<ToastNotification>(live.Values)) {
                try { notifier.Hide(toast); } catch { }
            }
            live.Clear();
        }
    }
}
