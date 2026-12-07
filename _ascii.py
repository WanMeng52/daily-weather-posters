from PIL import Image


def ascii_art(path, w=100):
    im = Image.open(path).convert('L')
    bg = im.getpixel((1, 1))
    h = max(1, int(im.height / im.width * w * 0.5))
    im = im.resize((w, h))
    px = list(im.getdata())
    chars = ' .:-=+*#%@'
    for y in range(h):
        line = ''
        for x in range(w):
            v = px[y * w + x]
            d = min(1, abs(v - bg) / 180)
            line += chars[min(len(chars) - 1, int(d * (len(chars) - 1) * 1.35))]
        print(line)


for name in ('ui-boot.png', 'ui-mobile-boot.png'):
    print('===', name, '===')
    ascii_art('_shots/' + name, 70 if 'mobile' in name else 100)
