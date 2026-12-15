"""Builds "Unsaved Brush": Knewave plus the accented Latin letters it lacks.

Every added letter is made from Knewave's own strokes, for Vietnamese, Central and
Eastern European, Turkish, Baltic and romanised (macron, caron) names. Knewave is under
the SIL Open Font License, which reserves its name, so the result is renamed.

Run from the repository root:  pip install fonttools brotli
  python scripts/fonts/build-unsaved-brush.py
"""
import unicodedata
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import DecomposingRecordingPen, RecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

SOURCE = 'src/assets/fonts/knewave-regular.ttf'
OUTPUT = 'src/assets/fonts/unsaved-brush.woff2'

font = TTFont(SOURCE, recalcTimestamp=False)
cmap = dict(font.getBestCmap())
glyphs = font.getGlyphSet()
metrics = font['hmtx']


def outline(char):
    pen = DecomposingRecordingPen(glyphs)
    glyphs[cmap[ord(char)]].draw(pen)
    return list(pen.value)


def contours(path):
    found, current = [], []
    for step in path:
        current.append(step)
        if step[0] in ('closePath', 'endPath'):
            found.append(current)
            current = []
    return found


def bounds(path):
    pen = BoundsPen(None)
    for op, args in path:
        getattr(pen, op)(*args)
    return pen.bounds


def place(path, centre, bottom, sx=1.0, sy=None):
    """Scale a stroke, then put its middle at `centre` and its lowest point at `bottom`."""
    sy = sx if sy is None else sy
    left, low, right, _ = bounds(path)
    out = RecordingPen()
    pen = TransformPen(out, (sx, 0, 0, sy, centre - (left + right) / 2 * sx, bottom - low * sy))
    for op, args in path:
        getattr(pen, op)(*args)
    return list(out.value)


GRAVE, ACUTE, CIRC, TILDE, MACRON, BREVE, DOT, HOOK, RING, DOUBLE, CARON, HORN, BELOW, COMMA, CEDILLA, OGONEK = (
    '\u0300\u0301\u0302\u0303\u0304\u0306\u0307\u0309\u030a\u030b\u030c\u031b\u0323\u0326\u0327\u0328')
DIAERESIS = '\u0308'
question_hook = max(contours(outline('?')), key=lambda c: bounds(c)[3])
# mark: (stroke, width scale, height scale)
ABOVE = {
    GRAVE: (outline('`'), .95, .95), ACUTE: (outline('´'), .95, .95), CIRC: (outline('ˆ'), .86, .62),
    TILDE: (outline('˜'), .95, .95), MACRON: (outline('-'), .62, .5), BREVE: (outline('˘'), .66, .6),
    DOT: (outline('.'), .8, .8), HOOK: (question_hook, .36, .36), RING: (outline('˚'), .85, .85),
    DOUBLE: (outline('˝'), .9, .9), CARON: (outline('ˇ'), .9, .75), DIAERESIS: (outline('¨'), .9, .9),
}
CAPITAL = .85  # capitals sit higher, so their accents are a little smaller


def build(char):
    letter, *marks = unicodedata.normalize('NFD', char)
    path = outline(letter)
    if letter in 'ij' and any(m in ABOVE for m in marks):
        path = [s for c in contours(path) if bounds(c)[1] < 400 for s in c]  # drop the dot
    left, low, right, high = bounds(path)
    advance, bearing = metrics[cmap[ord(letter)]]
    middle = (left + right) / 2
    if HORN in marks:
        marks.remove(HORN)
        path += place(outline('’'), right + (0 if letter.isupper() else 15), high - 150, .8, .75)
        advance += 75
    if BELOW in marks:
        marks.remove(BELOW)
        path += place(outline('.'), middle, low - 165, .75)
    # Baltic letters are stored as "cedilla" but drawn with a comma; g wears it on top.
    if CEDILLA in marks and letter in 'GgKkLlNnRr':
        marks[marks.index(CEDILLA)] = COMMA
    if COMMA in marks:
        marks.remove(COMMA)
        path += (place(outline('‘'), middle + 30, high + 25, .7) if letter == 'g'
                 else place(outline(','), middle, low - 215, .7))
    if CEDILLA in marks:
        marks.remove(CEDILLA)
        mark = outline('¸')
        path += place(mark, middle, low + 25 - (bounds(mark)[3] - bounds(mark)[1]))
    if OGONEK in marks:
        marks.remove(OGONEK)
        mark = place(outline('˛'), 0, 0, .75)
        path += place(mark, right - 110 if letter in 'AaUu' else middle + 40,
                      low + 45 - (bounds(mark)[3] - bounds(mark)[1]))
    if CARON in marks and letter in 'dtLl':  # these take an apostrophe, not a caron
        marks.remove(CARON)
        path += place(outline('’'), right + 45, high - 240, .7)
        advance += 110
    size = CAPITAL if letter.isupper() else 1
    floor = high + (20 if letter.isupper() else 35)
    if len(marks) == 2:
        # Two accents share one line where they can, so tall names stay inside the heading.
        first, second = marks
        stroke, sx, sy = ABOVE[first]
        if second in (TILDE, MACRON, CARON) or first == DIAERESIS:
            lower = place(stroke, middle + 10, floor - 10, sx * size, sy * size)
            stroke, sx, sy = ABOVE[second]
            upper = place(stroke, middle + 35, bounds(lower)[3] + 5, sx * size * .85, sy * size * .7)
        else:
            lower = place(stroke, middle - 65, floor - 10, sx * size * .88, sy * size)
            stroke, sx, sy = ABOVE[second]
            upper = place(stroke, 0, floor + 75 * size, sx * size * .8, sy * size * .8)
            upper = place(upper, bounds(lower)[2] + 38 + (bounds(upper)[2] - bounds(upper)[0]) / 2, floor + 70 * size)
        path += lower + upper
    elif marks:
        stroke, sx, sy = ABOVE[marks[0]]
        path += place(stroke, middle + 25, floor, sx * size, sy * size)
    return path, (advance, bearing)


def special(char):
    """Letters with a bar, which Unicode does not split into a letter and an accent."""
    if char == 'ı':
        return [s for c in contours(outline('i')) if bounds(c)[1] < 400 for s in c], metrics[cmap[ord('i')]]
    letter = {'Đ': 'D', 'đ': 'd', 'ł': 'l', 'Ł': 'L', 'ħ': 'h', 'Ħ': 'H'}[char]
    path = outline(letter)
    left, low, right, high = bounds(path)
    centre, bottom, width = {
        'Đ': (left + 135, 300, .6),
        'đ': (right - 95, high - 190, .56), 'ħ': (left + 190, high - 190, .56),
        'Ħ': ((left + right) / 2, high - 250, 1.15),
        'ł': ((left + right) / 2, 330, .55), 'Ł': (left + 170, 300, .62)}[char]
    path += place(outline('-'), centre, bottom, width, .5)
    return path, metrics[cmap[ord(letter)]]


wanted = set('đĐıłŁħĦ')
for code in [*range(0x100, 0x180), *range(0x1CD, 0x1DD), *range(0x218, 0x21C), *range(0x1EA0, 0x1EFA), 0x1A0, 0x1A1, 0x1AF, 0x1B0]:
    parts = unicodedata.normalize('NFD', chr(code))
    if len(parts) > 1 and all(m in ABOVE or m in (HORN, BELOW, COMMA, CEDILLA, OGONEK) for m in parts[1:]):
        wanted.add(chr(code))

added = {}
for char in sorted(wanted):
    if ord(char) in cmap:
        continue
    path, metric = special(char) if char in 'đĐıłŁħĦ' else build(char)
    pen = TTGlyphPen(None)
    for op, args in path:
        getattr(pen, op)(*args)
    name = 'uni%04X' % ord(char)
    glyph = pen.glyph()
    glyph.recalcBounds(font['glyf'])
    font['glyf'][name] = glyph
    metrics[name] = (metric[0], glyph.xMin)
    added[ord(char)] = name

for table in font['cmap'].tables:
    if table.isUnicode():
        table.cmap.update(added)
for record in font['name'].names:
    if record.nameID in (1, 3, 4, 18):
        record.string = 'Unsaved Brush'
    elif record.nameID == 6:
        record.string = 'UnsavedBrush-Regular'
    elif record.nameID == 5:
        record.string = 'Version 1.001; accented letters added by The Unsaved'
for table in ('DSIG', 'FFTM'):
    if table in font:
        del font[table]
font.flavor = 'woff2'
font.save(OUTPUT)
print(f'{len(added)} letters added')
