"""Read a single comic page or plain-text EPUB chapter without extracting files."""
import json
import posixpath
import re
import sys
import zipfile
from html.parser import HTMLParser
from urllib.parse import unquote
from xml.etree import ElementTree

class Plain(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.hide = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "head"):
            self.hide += 1
        if tag in ("p", "br", "h1", "h2", "h3", "li", "div"):
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in ("script", "style", "head"):
            self.hide = max(0, self.hide - 1)

    def handle_data(self, data):
        if not self.hide:
            self.parts.append(data)

with zipfile.ZipFile(sys.argv[1]) as archive:
    def read(name, limit=3000000):
        info = archive.getinfo(name)
        if info.file_size > limit or info.flag_bits & 1:
            raise ValueError("unsupported entry")
        return archive.read(info)

    if len(archive.filelist) > 12000:
        raise ValueError("too many entries")
    if sys.argv[1].lower().endswith(".epub"):
        def xml(name):
            doc = read(name)
            if b'<!DOCTYPE' in doc or b'<!ENTITY' in doc:
                raise ValueError("DTD unsupported")
            return ElementTree.fromstring(doc)
        path = xml("META-INF/container.xml").find(".//{*}rootfile").attrib["full-path"]
        package = xml(path)
        manifest = {node.get("id"): node.get("href") for node in package.findall(".//{*}item")}
        pages = [posixpath.normpath(posixpath.join(posixpath.dirname(path), unquote(manifest[node.get('idref')])))
                 for node in package.findall(".//{*}itemref")]
    else:
        pages = sorted([n for n in archive.namelist() if n.lower().endswith(('.jpg','.jpeg','.png','.webp'))
                        and not n.startswith('__MACOSX/')], key=lambda n: re.split(r'(\d+)',re.sub(r'\d+',lambda m:m[0].zfill(12),n.lower())))
    index = int(sys.argv[2])
    if not pages:
        raise ValueError("empty")
    if index == -1:
        print(json.dumps(len(pages)))
    elif sys.argv[1].lower().endswith(".epub"):
        parser = Plain()
        parser.feed(read(pages[index]).decode('utf-8', 'replace'))
        print(json.dumps({"text":''.join(parser.parts).strip()},ensure_ascii=False))
    else:
        data = read(pages[index], 16000000)
        if not data.startswith((b'\xff\xd8\xff',b'\x89PNG\r\n\x1a\n',b'RIFF')):
            raise ValueError("invalid image")
        sys.stdout.buffer.write(data)
