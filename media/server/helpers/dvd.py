"""Local, unencrypted DVD-Video only. Stdout is a framed JPEG / PCM stream."""
import json
import os
import struct
import sys
import threading

out = os.dup(1)
os.dup2(2, 1)  # keep native library diagnostics out of the binary protocol
import gi
gi.require_version("Gst", "1.0")
gi.require_version("GstVideo", "1.0")
from gi.repository import Gst, GstVideo, GLib

Gst.init(None)
loop = GLib.MainLoop()
player = Gst.ElementFactory.make("playbin")
player.set_property("uri", "dvd://")
player.connect("source-setup", lambda _, src: src.set_property("device", sys.argv[1]))
lock = threading.Lock()
dims = [720, 576]
failed = False

def send(kind, payload):
    packet = memoryview(struct.pack(">BI", kind, len(payload)) + payload)
    with lock:
        while packet:
            packet = packet[os.write(out, packet):]

def sample(sink, kind):
    frame = sink.emit("pull-sample")
    if not frame:
        return Gst.FlowReturn.EOS
    data = frame.get_buffer()
    if kind == 1:
        caps = frame.get_caps().get_structure(0)
        dims[:] = [caps.get_value("width"), caps.get_value("height")]
    send(kind, data.extract_dup(0, data.get_size()))
    return Gst.FlowReturn.OK

def build(pipeline, kind):
    bin = Gst.parse_bin_from_description(pipeline + " ! appsink name=output emit-signals=true sync=true max-buffers=3 drop=true", True)
    sink = bin.get_by_name("output")
    sink.connect("new-sample", sample, kind)
    return bin

video = build("videoconvert ! videoscale ! video/x-raw,format=I420,pixel-aspect-ratio=1/1 ! jpegenc quality=84", 1)
audio = build("audioconvert ! audioresample ! audio/x-raw,format=S16LE,rate=48000,channels=2,layout=interleaved", 2)
player.set_property("video-sink", video)
player.set_property("audio-sink", audio)
commands = {"menu": 1, "title": 2, "root": 3, "audio": 5, "subtitles": 4,
            "up": 22, "down": 23, "left": 20, "right": 21, "enter": 24}

def nav(action, x=0, y=0):
    fields = Gst.Structure.new_empty("application/x-gst-navigation")
    if action in commands:
        event = GstVideo.Navigation.event_new_command(GstVideo.NavigationCommand(commands[action]))
        video.get_static_pad("sink").push_event(event)
        return
    else:
        fields.set_value("event", action)
        fields.set_value("pointer_x", float(x * dims[0]))
        fields.set_value("pointer_y", float(y * dims[1]))
        if action != "mouse-move":
            fields.set_value("button", 1)
    video.get_static_pad("sink").push_event(Gst.Event.new_navigation(fields))

def read_input(fd, condition):
    line = sys.stdin.readline()
    if not line:
        loop.quit()
        return False
    msg = json.loads(line)
    action = msg["action"]
    if action == "click":
        for e in ["mouse-move", "mouse-button-press", "mouse-button-release"]:
            nav(e, msg["x"], msg["y"])
    elif action in commands:
        nav(action)
    elif action in ("pause", "play"):
        player.set_state(Gst.State.PAUSED if action == "pause" else Gst.State.PLAYING)
    return True

def bus_event(bus, msg):
    global failed
    if msg.type == Gst.MessageType.ERROR:
        print(msg.parse_error(), file=sys.stderr)
        failed = True
        loop.quit()
    elif msg.type == Gst.MessageType.EOS:
        loop.quit()

def heartbeat():
    send(0, b"")
    return True

GLib.timeout_add_seconds(10, heartbeat)
bus = player.get_bus()
bus.add_signal_watch()
bus.connect("message", bus_event)
GLib.io_add_watch(0, GLib.IO_IN | GLib.IO_HUP, read_input)
player.set_state(Gst.State.PLAYING)
try:
    loop.run()
finally:
    player.set_state(Gst.State.NULL)
sys.exit(int(failed))
