from PIL import Image

im = Image.open('_shots/en-title-inline.png').convert('RGB')
w, h = im.size
cw = 120
ch = max(1, int(h / w * cw * 0.5))
im = im.resize((cw, ch))
px = im.load()
for y in range(ch):
    line = ''
    for x in range(cw):
        r, g, b = px[x, y]
        if b > 200 and r < 80 and g < 130:
            c = 'B'
        elif r > 180 and g < 120:
            c = 'R'
        elif r > 180 and g > 160 and b > 160:
            c = '#'
        elif r > 120 and g > 120 and b > 120:
            c = '+'
        elif max(r, g, b) < 35:
            c = ' '
        else:
            c = '.'
        line += c
    print(line)
