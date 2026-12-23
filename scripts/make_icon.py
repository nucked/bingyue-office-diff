#!/usr/bin/env python3
"""Draw the 1024px app icon for 并阅."""
from __future__ import annotations

import math
import sys
from PIL import Image, ImageDraw, ImageFilter

S = 2  # supersampling factor
W = 1024 * S


def px(value: float) -> int:
    return int(round(value * S))


def gradient_background():
    size = W
    img = Image.new("RGB", (size, size), "#1B4434")
    pixels = img.load()
    for y in range(size):
        t = y / (size - 1)
        # dark forest green, slightly warmer at the top
        r = int(34 * (1 - t) + 20 * t)
        g = int(88 * (1 - t) + 58 * t)
        b = int(67 * (1 - t) + 43 * t)
        for x in range(size):
            glow = max(0.0, 1.0 - math.hypot((x - size * 0.22) / size, (y - size * 0.12) / size) / 0.85)
            pixels[x, y] = (
                min(255, r + int(18 * glow)),
                min(255, g + int(24 * glow)),
                min(255, b + int(12 * glow)),
            )
    return img.convert("RGBA")


def rounded_mask(size, radius, inset=0):
    mask = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle((inset, inset, size - inset - 1, size - inset - 1), radius=radius, fill=255)
    return mask


def rotated_layer(canvas_size, draw_fn, angle, center):
    layer = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    draw_fn(layer)
    rotated = layer.rotate(angle, resample=Image.Resampling.BICUBIC, center=center)
    return rotated


def page_layer(width, height, page_color, seed=0):
    layer = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    x0, y0 = center_for(width, height)
    radius = px(34)
    d.rounded_rectangle((x0, y0, x0 + width, y0 + height), radius=radius, fill=page_color)
    # inner subtle border
    d.rounded_rectangle((x0 + px(2), y0 + px(2), x0 + width - px(2), y0 + height - px(2)), radius=radius - px(2), outline=(255, 255, 255, 160), width=px(2))
    return layer, (x0, y0)


def center_for(width, height, offset_x=0, offset_y=0):
    return px(392 + offset_x), px(190 + offset_y)


def draw_old_page(layer):
    # this draws in final (unrotated) 2048 space; the page itself will rotate around its center
    pass


def main():
    out_path = sys.argv[1] if len(sys.argv) > 1 else "icon_1024.png"
    bg = gradient_background()

    # soft top-left highlight
    glow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((px(-160), px(-180), px(760), px(620)), fill=(255, 238, 196, 26))
    glow = glow.filter(ImageFilter.GaussianBlur(px(90)))
    bg = Image.alpha_composite(bg, glow)

    # overlap composition: a pale rear page + a bright front page
    rear_w, rear_h = px(456), px(566)
    front_w, front_h = px(470), px(610)
    rx, ry = px(248), px(228)
    fx, fy = px(316), px(196)
    rear_center = (rx + rear_w // 2, ry + rear_h // 2)
    front_center = (fx + front_w // 2, fy + front_h // 2)

    def paint_rear(layer):
        d = ImageDraw.Draw(layer)
        d.rounded_rectangle((rx, ry, rx + rear_w, ry + rear_h), radius=px(36), fill=(247, 240, 222, 138))

    def paint_front(layer):
        d = ImageDraw.Draw(layer)
        radius = px(36)
        d.rounded_rectangle((fx + px(9), fy + px(16), fx + front_w + px(9), fy + front_h + px(16)), radius=radius, fill=(7, 23, 16, 92))
        d.rounded_rectangle((fx, fy, fx + front_w, fy + front_h), radius=radius, fill=(255, 252, 243, 255))
        # top meta dot + tiny bar
        d.ellipse((fx + px(46), fy + px(50), fx + px(64), fy + px(68)), fill=(200, 139, 58, 255))
        d.rounded_rectangle((fx + px(76), fy + px(52), fx + px(172), fy + px(63)), radius=px(5), fill=(213, 208, 195, 255))
        # heading
        d.rounded_rectangle((fx + px(44), fy + px(105), fx + px(284), fy + px(130)), radius=px(10), fill=(31, 76, 58, 255))
        d.rounded_rectangle((fx + px(44), fy + px(148), fx + px(208), fy + px(172)), radius=px(10), fill=(33, 79, 61, 255))
        # body lines
        widths = [388, 338, 372, 292, 356]
        colors = [(217, 213, 203), (224, 221, 212), (223, 219, 210), (228, 225, 216), (223, 220, 211)]
        y = 228
        for i, width in enumerate(widths):
            d.rounded_rectangle((fx + px(44), fy + px(y), fx + px(44 + width), fy + px(y + 13)), radius=px(6.5), fill=colors[i] + (255,))
            y += 40
        # orange edit mark (removal)
        y = 438
        d.rounded_rectangle((fx + px(38), fy + px(y), fx + px(418), fy + px(y + 54)), radius=px(13), fill=(251, 236, 227, 255))
        d.rounded_rectangle((fx + px(54), fy + px(y + 19), fx + px(250), fy + px(y + 33)), radius=px(7), fill=(173, 83, 66, 255))
        d.line((fx + px(58), fy + px(y + 26), fx + px(246), fy + px(y + 26)), fill=(173, 83, 66, 255), width=px(4))
        # green edit mark (addition)
        y = 506
        d.rounded_rectangle((fx + px(38), fy + px(y), fx + px(418), fy + px(y + 58)), radius=px(13), fill=(222, 241, 229, 255))
        d.rounded_rectangle((fx + px(54), fy + px(y + 21), fx + px(318), fy + px(y + 35)), radius=px(7), fill=(45, 119, 85, 255))
        # small amber accent at bottom right
        d.rounded_rectangle((fx + px(332), fy + px(272), fx + px(368), fy + px(278)), radius=px(3), fill=(200, 139, 58, 230))

    # shadow under rear page
    shadow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rounded_rectangle((rx + px(12), ry + px(40), rx + rear_w + px(18), ry + rear_h + px(52)), radius=px(42), fill=(4, 16, 11, 130))
    shadow = shadow.filter(ImageFilter.GaussianBlur(px(26)))

    rear = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    paint_rear(rear)
    rear = rear.rotate(-8.5, resample=Image.Resampling.BICUBIC, center=rear_center)

    front = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    paint_front(front)
    front = front.rotate(4.2, resample=Image.Resampling.BICUBIC, center=front_center)

    # shadow for the front sheet
    front_shadow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    fd = ImageDraw.Draw(front_shadow)
    fd.rounded_rectangle((fx + px(22), fy + px(54), fx + front_w + px(40), fy + front_h + px(70)), radius=px(46), fill=(4, 16, 11, 135))
    front_shadow = front_shadow.filter(ImageFilter.GaussianBlur(px(30)))
    front_shadow = front_shadow.rotate(4.2, resample=Image.Resampling.BICUBIC, center=front_center)

    canvas = Image.alpha_composite(bg, shadow)
    canvas = Image.alpha_composite(canvas, rear)
    canvas = Image.alpha_composite(canvas, front_shadow)
    canvas = Image.alpha_composite(canvas, front)

    # rounded-square icon mask + subtle rim
    mask = rounded_mask(W, px(222), px(56))
    rounded = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    rounded.paste(canvas, (0, 0), mask)
    d = ImageDraw.Draw(rounded)
    d.rounded_rectangle((px(58), px(58), W - px(59), W - px(59)), radius=px(220), outline=(255, 255, 255, 42), width=px(4))

    # small green check badge bottom-right, echoing the "aligned" motif
    bx, by, br = px(752), px(760), px(142)
    badge = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    bd = ImageDraw.Draw(badge)
    bd.ellipse((bx - br, by - br + px(12), bx + br, by + br + px(12)), fill=(3, 15, 10, 110))
    badge = badge.filter(ImageFilter.GaussianBlur(px(18)))
    rounded = Image.alpha_composite(rounded, badge)
    bd = ImageDraw.Draw(rounded)
    bd.ellipse((bx - br, by - br, bx + br, by + br), fill=(231, 181, 102, 255), outline=(255, 246, 224, 255), width=px(10))
    # check mark
    bd.line(
        [(bx - px(58), by + px(2)), (bx - px(12), by + px(46)), (bx + px(68), by - px(48))],
        fill=(31, 70, 52, 255),
        width=px(28),
        joint="curve",
    )

    # downsample for crisp edges
    result = rounded.resize((1024, 1024), Image.Resampling.LANCZOS)
    result.save(out_path, "PNG")
    print("icon written:", out_path)


if __name__ == "__main__":
    main()
