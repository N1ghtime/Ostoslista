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


def find(label):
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
