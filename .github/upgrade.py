"""Exercise an in-place update using only synthetic data on an emulator."""
import io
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


def find(label, exact=False):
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
            labels.append(text)
            if (text == label if exact else label in text):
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
page = Image.new("RGB", (960, 480), (160, 240, 218))
font = ImageFont.truetype("DejaVuSans.ttf", 62)
ImageDraw.Draw(page).text((90, 160), "Banaani 3", fill="darkblue", font=font)
page.save("list.png")
# Register with MediaStore directly. A file pushed to storage alone is
# sometimes invisible to the Android 14 system photo picker.
media = "content://media/external/images/media"
adb("shell", "content", "insert", "--uri", media, "--bind", "_display_name:s:list.png",
    "--bind", "mime_type:s:image/png", "--bind", "relative_path:s:Pictures/")
query = adb("shell", "content", "query", "--uri", media, "--projection", "_id:_display_name")
print(query)
match = re.search(r"_id=(\d+), _display_name=list.png", query)
if match:
    subprocess.run(["adb", "shell", "content", "write", "--uri", media + "/" + match[1]],
                   input=open("list.png", "rb").read(), check=True)
adb("push", "list.png", "/sdcard/Download/list.png")
adb("shell", "am", "broadcast", "-a", "android.intent.action.MEDIA_SCANNER_SCAN_FILE",
    "-d", "file:///sdcard/Download/list.png")
adb("shell", "wm", "size", "1400x2600")
adb("shell", "wm", "density", "240")
time.sleep(3)
tap(find("Ostoslistan kuva"))
tap(find("Valitse kuva", exact=True))
# Android's Compose picker omits resource IDs. Locate the unique mint image.
for attempt in range(12):
    shot = Image.open(io.BytesIO(subprocess.check_output(["adb", "exec-out", "screencap", "-p"]))).convert("RGB")
    points = [(x,y) for y in range(0,shot.height,12) for x in range(0,shot.width,12)
              if all(abs(a-b) < 14 for a,b in zip(shot.getpixel((x,y)), (160,240,218)))]
    if len(points) > 40:
        x, y = points[len(points)//2]
        tap((x,y,x,y))
        break
    time.sleep(2)
else:
    tap(find("More options"))
    tap(find("Browse"))
    try:
        tap(find("list.png"))
    except RuntimeError:
        tap(find("Show roots"))
        tap(find("Downloads"))
        tap(find("list.png"))
find("Tarkista ehdotukset")
find("Kuvasta luettu")
find("banaani")
find("3", exact=True)
find("Lisää listalle (1)")
print("Release APK recognized synthetic shopping text on Android.")
