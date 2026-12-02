// Utdrag av ekte ffmpeg-logger slik Jellyfin skriver dem (FFmpeg.Transcode-….log): JSON-hode, kommandolinjen og så
// det ffmpeg skrev på stderr. Adressene er byttet ut med eksempler.

const HEADER = '{"Protocol":1,"Id":null,"Path":"http://192.168.1.20:7979/api/livetv/feed/ch/nrk1.m3u8?k=abc","MediaStreams":[]}';

const VAAPI_COMMAND =
  '/usr/lib/jellyfin-ffmpeg/ffmpeg -analyzeduration 3000000 -probesize 1000000 -fflags +igndts -init_hw_device vaapi=va:/dev/dri/renderD128,driver=iHD ' +
  '-filter_hw_device va -hwaccel vaapi -hwaccel_output_format vaapi -noautorotate -i "http://192.168.1.20:7979/api/livetv/feed/ch/nrk1.m3u8?k=abc" ' +
  '-map_metadata -1 -map_chapters -1 -threads 0 -map 0:0 -map 0:1 -map -0:s -codec:v:0 h264_vaapi -rc_mode VBR -b:v 3616000 -maxrate 3616000 ' +
  '-bufsize 7232000 -vf "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709,deinterlace_vaapi=rate=field:auto=1,scale_vaapi=w=1280:h=720:format=nv12:extra_hw_frames=24" ' +
  '-codec:a:0 libfdk_aac -ac 2 -ab 256000 -f hls -max_delay 5000000 -hls_time 3 -hls_segment_type mpegts -start_number 0 ' +
  '-hls_segment_filename "/config/transcodes/4f1c%d.ts" -hls_playlist_type event -hls_list_size 0 -y "/config/transcodes/4f1c.m3u8"';

const BANNER = `ffmpeg version 7.0.2-Jellyfin Copyright (c) 2000-2024 the FFmpeg developers
  built with gcc 12 (Debian 12.2.0-14)
  configuration: --prefix=/usr/lib/jellyfin-ffmpeg --target-os=linux --enable-vaapi --enable-libfdk-aac
  libavutil      59.  8.100 / 59.  8.100
  libavcodec     61.  3.100 / 61.  3.100`;

const INPUT = `[hls @ 0x55d0b3c0a2c0] Skip ('#EXT-X-VERSION:6')
[hls @ 0x55d0b3c0a2c0] Opening 'https://nrk-live-no.akamaized.net/nrk1/v720.m3u8' for reading
Input #0, hls, from 'http://192.168.1.20:7979/api/livetv/feed/ch/nrk1.m3u8?k=abc':
  Duration: N/A, start: 1.400000, bitrate: N/A
  Program 0
    Metadata:
      variant_bitrate : 3500000
  Stream #0:0: Video: h264 (High) ([27][0][0][0] / 0x001B), yuv420p(tv, bt709, progressive), 1280x720 [SAR 1:1 DAR 16:9], 50 fps, 50 tbr, 90k tbn
  Stream #0:1: Audio: aac (LC) ([15][0][0][0] / 0x000F), 48000 Hz, stereo, fltp
Stream mapping:
  Stream #0:0 -> #0:0 (h264 (native) -> h264 (h264_vaapi))
  Stream #0:1 -> #0:1 (aac (native) -> aac (libfdk_aac))
Press [q] to stop, [?] for help
Output #0, hls, to '/config/transcodes/4f1c.m3u8':
  Metadata:
    encoder         : Lavf61.1.100
  Stream #0:0: Video: h264 (High), vaapi(tv, bt709, progressive), 1280x720 [SAR 1:1 DAR 16:9], q=2-31, 3616 kb/s, 50 fps, 90k tbn
  Stream #0:1: Audio: aac (libfdk_aac), 48000 Hz, stereo, s16, 256 kb/s`;

/** Normal slutt: Jellyfin stoppet ffmpeg (klienten koblet fra). Bare statistikklinjen – varselet eieren fikk 2.12.2026. */
export const LOG_NORMAL_END = `${HEADER}
${VAAPI_COMMAND}

${BANNER}
${INPUT}
[hls @ 0x55d0b3c4a100] Opening '/config/transcodes/4f1c96.ts' for writing
frame=12011 fps= 50 q=-0.0 size=N/A time=00:04:00.20 bitrate=N/A speed=   1x
[out#0/hls @ 0x14c11f9fac80] video:360KiB audio:6394KiB subtitle:0KiB other streams:0KiB global headers:0KiB muxing overhead: unknown
frame=12030 fps= 50 q=-0.0 Lsize=N/A time=00:04:00.58 bitrate=N/A speed=   1x
Exiting normally, received signal 15.
`;

/** Bare statistikklinjen (slik «Årsak» i varselet var). */
export const LOG_STATS_ONLY = `${VAAPI_COMMAND}
[out#0/hls @ 0x14c11f9fac80] video:360KiB audio:6394KiB subtitle:0KiB other streams:0KiB global headers:0KiB muxing overhead: unknown
`;

/** Kildefeil: IPTV-kilden svarer 403 midt i sendingen (tokenet utløp / geosperre). Maskinvaren har ingen skyld. */
export const LOG_SOURCE_403 = `${HEADER}
${VAAPI_COMMAND}

${BANNER}
${INPUT}
[https @ 0x7f3a5c012e40] HTTP error 403 Forbidden
[hls @ 0x55d0b3c0a2c0] Failed to reload playlist 0
[https @ 0x7f3a5c013a80] HTTP error 403 Forbidden
[hls @ 0x55d0b3c0a2c0] Failed to open segment 1234 of playlist 0
[in#0/hls @ 0x55d0b3c09f00] Error during demuxing: Input/output error
[vost#0:0/h264_vaapi @ 0x55d0b3d10a40] Error submitting a packet to the muxer: Broken pipe
[out#0/hls @ 0x55d0b3c4a080] video:1520KiB audio:310KiB subtitle:0KiB other streams:0KiB global headers:0KiB muxing overhead: unknown
Conversion failed!
`;

/** Ekte VAAPI-feil: driveren mangler / feil rendernode – ffmpeg kommer ikke i gang. */
export const LOG_VAAPI_INIT = `${HEADER}
${VAAPI_COMMAND}

${BANNER}
[AVHWDeviceContext @ 0x55f8c2d0a6c0] libva: vaGetDriverNameByIndex() failed with unknown libva error, driver_name = (null)
[AVHWDeviceContext @ 0x55f8c2d0a6c0] Failed to initialise VAAPI connection: -1 (unknown libva error).
Device creation failed: -5.
Failed to set value 'vaapi=va:/dev/dri/renderD128,driver=iHD' for option 'init_hw_device': Input/output error
Error parsing global options: Input/output error
`;

/** Ekte VAAPI-feil underveis: hw-filteret får ikke laget rammer. */
export const LOG_VAAPI_FILTER = `${VAAPI_COMMAND}
${BANNER}
${INPUT}
[Parsed_scale_vaapi_2 @ 0x7f1e3c008a40] Failed to create processing pipeline config: 12 (the requested VAProfile is not supported).
[Parsed_scale_vaapi_2 @ 0x7f1e3c008a40] Failed to configure output pad on Parsed_scale_vaapi_2
[vf#0:0 @ 0x55d0b3d0f880] Error reinitializing filters!
[vf#0:0 @ 0x55d0b3d0f880] Task finished with error code: -38 (Function not implemented)
[vf#0:0 @ 0x55d0b3d0f880] Terminating thread with return code -38 (Function not implemented)
Conversion failed!
`;

/** Programvarekoding som feiler på selve filen – ikke maskinvare. */
export const LOG_SOFTWARE_FILE = `/usr/lib/jellyfin-ffmpeg/ffmpeg -i file:"/media/Film.mkv" -codec:v:0 libx264 -f hls out.m3u8
${BANNER}
[matroska,webm @ 0x55d0b3c0a2c0] Invalid data found when processing input
[in#0 @ 0x55d0b3c09f00] Error opening input: Invalid data found when processing input
Error opening input file /media/Film.mkv.
`;
