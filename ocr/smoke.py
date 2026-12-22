import json
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np


def read(image):
    app = Path(sys.executable).parent / 'engine.py'
    result = subprocess.run([sys.executable, '-X', 'utf8', str(app)],
                            input=cv2.imencode('.png', image)[1].tobytes(),
                            stdout=subprocess.PIPE, check=True, timeout=100)
    return json.loads(result.stdout)


page = np.full((480, 960, 3), 255, np.uint8)
assert read(page) == []
cv2.putText(page, 'Banaani 3', (80, 260), cv2.FONT_HERSHEY_SIMPLEX, 3, (20, 20, 20), 6)
rows = read(page)
print(rows)
assert any(row['name'] == 'banaani' and row['count'] == 3 and row['selected'] for row in rows)
cv2.imwrite(str(Path(sys.executable).parent.parent / 'fixture.png'), page)

page.fill(255)
cv2.putText(page, 'Tortillat 2', (80, 260), cv2.FONT_HERSHEY_SIMPLEX, 3, (20, 20, 20), 6)
cv2.imwrite(str(Path(sys.executable).parent.parent / 'group.png'), page)
