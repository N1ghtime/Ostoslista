"""Exercise an in-place update using only synthetic data on an emulator."""
import re
import subprocess
import time
import xml.etree.ElementTree as ET

PACKAGE = "fi.ostoslista.ostoslista.beta"
ACTIVITY = PACKAGE + "/fi.ostoslista.ostoslista.MainActivity"


def adb(*args):
    return subprocess.check_output(["adb", *args], text=True, timeout=100).strip()


def launch():
    adb("shell", "am", "start", "-W", "-n", ACTIVITY)
    time.sleep(3)


def find(label, resource=False):
    labels = []
    for _ in range(10):
        result = adb("shell", "uiautomator", "dump", "/sdcard/ui.xml")
        if "dumped" not in result:
            time.sleep(2)
            continue
        nodes = ET.fromstring(adb("exec-out", "cat", "/sdcard/ui.xml"))
        labels = []
        for node in nodes.iter("node"):
            text = node.get("content-desc", "") + node.get("text", "")
            if resource:
                text = node.get("resource-id", "")
            labels.append(text)
            if label in text:
                return list(map(int, re.findall(r"\d+", node.get("bounds"))))
        time.sleep(1)
    raise RuntimeError(f"Missing {label} in {labels}")


print(adb("install", "previous-signed.apk"))
launch()
left, top, right, bottom = find("Lisää viisi esimerkkituotetta")
adb("shell", "input", "tap", str((left + right) // 2), str((top + bottom) // 2))
find("Tuotteet (5)")
adb("shell", "am", "force-stop", PACKAGE)
print(adb("install", "-r", "Ostoslista-Beta.apk"))
launch()
find("Tuotteet (5)")
find("Kevytmaito")
print("Five saved entries survived the APK upgrade.")


def tap(bounds):
    x, y, x2, y2 = bounds
    adb("shell", "input", "tap", str((x+x2)//2), str((y+y2)//2))
    time.sleep(2)


# Exercise the release build through the system photo picker.
from PIL import Image, ImageDraw, ImageFont
page = Image.new("RGB", (960, 480), "white")
font = ImageFont.truetype("DejaVuSans.ttf", 62)
ImageDraw.Draw(page).text((90, 160), "Banaani 3", fill="darkblue", font=font)
page.save("list.png")
adb("push", "list.png", "/sdcard/Pictures/list.png")
adb("shell", "am", "broadcast", "-a", "android.intent.action.MEDIA_SCANNER_SCAN_FILE",
    "-d", "file:///sdcard/Pictures/list.png")
adb("shell", "wm", "size", "1400x2600")
adb("shell", "wm", "density", "240")
time.sleep(3)
tap(find("Valitse kuva"))
tap(find("icon_thumbnail", resource=True))
find("Tarkista ehdotukset")
find("Kuvasta luettu")
find("banaani")
find("Lisää listalle (1)")
print("Release APK recognized synthetic shopping text on Android.")
