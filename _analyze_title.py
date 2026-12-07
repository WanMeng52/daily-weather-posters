from PIL import Image
import collections

im = Image.open('_shots/en-title-inline.png').convert('RGB')
w, h = im.size
print('size', w, h)
red_rows = collections.Counter()
blue_rows = collections.Counter()
red_px = []
blue_px = []
for y in range(120, min(h, 800)):
    for x in range(40, min(w, 1250)):
        r, g, b = im.getpixel((x, y))
        if r > 170 and g < 120 and b < 170 and r - b > 60:
            red_rows[y] += 1
            red_px.append((x, y))
        elif b > 170 and g > 110 and r < 130 and b - r > 60:
            blue_rows[y] += 1
            blue_px.append((x, y))

print('red total', len(red_px), 'bbox', (min(p[0] for p in red_px), min(p[1] for p in red_px), max(p[0] for p in red_px), max(p[1] for p in red_px)) if red_px else None)
print('blue total', len(blue_px), 'bbox', (min(p[0] for p in blue_px), min(p[1] for p in blue_px), max(p[0] for p in blue_px), max(p[1] for p in blue_px)) if blue_px else None)

print('\nrow histogram (only rows with >20):')
for y in range(120, min(h, 800)):
    if red_rows[y] > 20 or blue_rows[y] > 20:
        print(y, 'R', red_rows[y], 'B', blue_rows[y])
