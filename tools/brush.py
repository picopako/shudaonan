"""Build the web subset from Ma Shan Zheng and LXGW WenKai Medium (both OFL)."""
from pathlib import Path
import sys
import freetype as ft
from ctypes import byref, c_short, c_ubyte
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import Glyph, GlyphCoordinates
from fontTools.ttLib.tables.ttProgram import Program
from fontTools import subset

font = TTFont(sys.argv[1])
table = font['glyf']
cmap = font.getBestCmap()

def part(base, contours, box, family=font):
    source = family['glyf'][family.getBestCmap()[ord(base)]]
    strokes = []
    for i in range(source.numberOfContours):
        if contours is not None and i not in contours:
            continue
        a = source.endPtsOfContours[i-1] + 1 if i else 0
        b = source.endPtsOfContours[i] + 1
        strokes.append([(x,y,f & 1) for (x,y),f in zip(source.coordinates[a:b],source.flags[a:b])])
    xx, yy, _ = zip(*(point for line in strokes for point in line))
    l, b, r, t = box
    def fit(x,y,flag):
        return (l+(r-l)*(x-min(xx))/(max(xx)-min(xx)), b+(t-b)*(y-min(yy))/(max(yy)-min(yy)),flag)
    return [[fit(*p) for p in stroke] for stroke in strokes]

def add(char,*parts):
    g = Glyph()
    g.endPtsOfContours, g.coordinates, g.flags = [], GlyphCoordinates(), bytearray()
    for strokes in parts:
        for stroke in strokes:
            for x,y,flag in stroke:
                g.coordinates.append((round(x),round(y)))
                g.flags.append(flag)
            g.endPtsOfContours.append(len(g.coordinates)-1)
    g.numberOfContours = len(g.endPtsOfContours)
    # Compensate for the stroke weight lost when fitting complex radicals.
    points=(ft.FT_Vector*len(g.coordinates))(*(ft.FT_Vector(x*64,y*64) for x,y in g.coordinates))
    tags=(c_ubyte*len(g.flags))(*g.flags)
    ends=(c_short*g.numberOfContours)(*g.endPtsOfContours)
    outline=ft.FT_Outline(g.numberOfContours,len(points),points,tags,ends,0)
    dx,dy={'嚱':(17,9),'巉':(16,9),'砯':(13,6),'豗':(13,12)}[char]
    assert ft.FT_Outline_EmboldenXY(byref(outline),64*dx,64*dy)==0
    g.coordinates=GlyphCoordinates([(round(p.x/64-dx/2),round(p.y/64-dy/2)) for p in points])
    g.program = Program()
    g.program.fromBytecode(b'')
    g.recalcBounds(table)
    name = 'uni%04X' % ord(char)
    table[name] = g
    font['hmtx'][name] = (1000,g.xMin)
    for mapping in font['cmap'].tables:
        if mapping.isUnicode():
            mapping.cmap[ord(char)] = name

# Retain the brush entries and tapered ends from the original component forms.
add('嚱',part('喊',[0,1],(26,210,244,583)),
    part('虎',[1,2,3],(181,13,605,829)),
    part('豆',None,(301,-36,596,324)),
    part('战',[2,3],(570,-103,981,788)))
add('巉',part('崎',[4],(30,188,301,686)),
    part('兔',[5],(385,629,642,837)),part('口',None,(394,543,782,725)),
    part('皆',[2,3],(353,351,895,573)),part('兔',None,(262,-115,973,393)))
add('砯',part('硝',[1,2],(24,106,405,658)),
    part('水',None,(336,-104,987,779)),part('冰',[1],(415,518,551,675)))

# Use the complete handwritten character. Its two top horizontals sit side
# by side, leaving room under 豕 for the final upward hook.
wenkai = TTFont(sys.argv[2])
hui = part('豗', None, (32,-94,950,765), wenkai)
for stroke in hui:
    for i,(x,y,flag) in enumerate(stroke):
        stroke[i] = (x + .048*(y-380), y + .061*(x-490), flag)
add('豗',hui)

text = ''.join(Path(p).read_text() for p in ['poem.js','main.js','index.html'])+'剑阁　'
chars = {ord(c) for c in text if ord(c)>127}
missing = sorted(chr(cp) for cp in chars if 0x4e00<=cp<=0x9fff and cp not in font.getBestCmap())
assert not missing,missing
sub = subset.Subsetter()
sub.populate(unicodes=chars)
sub.subset(font)
for i,value in [(1,'Shu Road Brush'),(3,'Shu Road Brush Regular 1.0'),(4,'Shu Road Brush Regular'),(6,'ShuRoadBrush-Regular')]:
    for record in font['name'].names:
        if record.nameID==i:record.string=value.encode(record.getEncoding())
font.flavor='woff2'
font.save('public/shu-brush.woff2')
