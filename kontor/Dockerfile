# Skjold Kontor – redigeringsmotoren (Collabora Online Development Edition, bygger på LibreOffice) med Skjold-temaet.
# Imaget er motorens offisielle image, uendret, pluss:
#   - Skjold-temaet (farger, fonter, logo) lagt ETTER motorens egne branding-filer
#   - en liten startfil (start.sh) som gjør enkle miljøvariabler om til motorens innstillinger
#   - busybox (statisk) for startfila, fordi motorens image ikke har et skall
#   - cloudflared (offisielt image, fast versjon) og sky.sh: Skjold-adressen kontor.<domene> via Skjold Cloud når
#     SKJOLD_CLOUD_KEY er satt. sky.sh er et lite busybox-skript som bruker openssl fra motorens image til HTTPS;
#     ingen Python eller Node trengs, så imaget blir bare cloudflared større.
#
#   - flere fonter (fri lisens, OFL) og erstatninger for vanlige Office-, Apple- og Google-fonter (motor/fonter.conf)
#   - LibreOffice-standarder (motor/skjold.xcd): norsk bokmål som dokumentspråk, stavekontroll mens du skriver,
#     Carlito som standardfont i nye dokumenter
#
#   docker build -t skjold-kontor kontor/
ARG MOTOR=collabora/code:26.04.6.2.1
ARG CLOUDFLARED=cloudflare/cloudflared:2026.10.7

FROM ${MOTOR} AS motor
FROM ${CLOUDFLARED} AS cloudflared

FROM busybox:1.37-musl AS bygg
ARG DIST=/usr/share/coolwsd/browser/dist
# Fontene: fra Google Fonts sitt repo på GitHub, låst til én commit og sjekket med sha256. Motorens image har allerede
# Carlito, Caladea, Liberation, DejaVu, Noto Sans/Serif, Open Sans og Source Sans Pro. Her kommer resten. Variable
# fonter (én fil for alle vektene) virker i LibreOffice. Lisensene (OFL) følger med i lisenser/.
# ADD gir filene modus 600, så de gjøres lesbare for motoren (brukeren cool) lenger ned.
ARG GF=https://raw.githubusercontent.com/google/fonts/3be84ecb1cb6f259e6766badc72d86fcb28f5232/ofl
ADD --checksum=sha256:29160a80ff49ddcab2c97711247e08b1fab27a484a329ce8b813d820dc559031 ${GF}/inter/Inter%5Bopsz%2Cwght%5D.ttf /fonter/Inter.ttf
ADD --checksum=sha256:acd98e64795781b2058f07b18475e0ecee2a0fe2b42a49e2f9e37d0d6bf66ce6 ${GF}/inter/Inter-Italic%5Bopsz%2Cwght%5D.ttf /fonter/Inter-Italic.ttf
ADD --checksum=sha256:3b031aa4216174205bd8471f88a49b91f093169e9e87bd5262242bc5967fe2e3 ${GF}/ibmplexsans/IBMPlexSans%5Bwdth%2Cwght%5D.ttf /fonter/IBMPlexSans.ttf
ADD --checksum=sha256:0b94c5e981993764db32bf9c610ecc60cbd34ad77ec2f10ba03c64ab75124d8e ${GF}/ibmplexsans/IBMPlexSans-Italic%5Bwdth%2Cwght%5D.ttf /fonter/IBMPlexSans-Italic.ttf
ADD --checksum=sha256:e882efa9c41949a528ac2369079ec5ef050c1c996bbd0bacce3c3326d44cf80d ${GF}/ibmplexserif/IBMPlexSerif-Regular.ttf /fonter/IBMPlexSerif-Regular.ttf
ADD --checksum=sha256:4b75b38be4673527231f49c48818d090c913d5042dd5c747b525bf6185d29ecb ${GF}/ibmplexserif/IBMPlexSerif-Italic.ttf /fonter/IBMPlexSerif-Italic.ttf
ADD --checksum=sha256:534c02c295999dd86e770457ece1d43db0de9256dd98bf741426f63ae904209e ${GF}/ibmplexserif/IBMPlexSerif-Bold.ttf /fonter/IBMPlexSerif-Bold.ttf
ADD --checksum=sha256:2a32b76ac19c1942bf5942dbbd2a1566e5f1ae9833e421ebcf36d3522715e153 ${GF}/ibmplexserif/IBMPlexSerif-BoldItalic.ttf /fonter/IBMPlexSerif-BoldItalic.ttf
ADD --checksum=sha256:6a3412f058c7d8dfd9170c41e85ade48e5156ecb89356110ca57a0a27734af46 ${GF}/ibmplexmono/IBMPlexMono-Regular.ttf /fonter/IBMPlexMono-Regular.ttf
ADD --checksum=sha256:3362fc791b0652193328b862c1c5f23a789bc7288b1617fa63302f88689a2a34 ${GF}/ibmplexmono/IBMPlexMono-Italic.ttf /fonter/IBMPlexMono-Italic.ttf
ADD --checksum=sha256:ac27abd6450a64dd94467580a02fe6235156d5b92f2926ebbc8e7489df64e0be ${GF}/ibmplexmono/IBMPlexMono-Bold.ttf /fonter/IBMPlexMono-Bold.ttf
ADD --checksum=sha256:af4e05a761e98c1adf064c48a6352c9bec1a6ad70982cd2a544149323391f98e ${GF}/ibmplexmono/IBMPlexMono-BoldItalic.ttf /fonter/IBMPlexMono-BoldItalic.ttf
ADD --checksum=sha256:84ff7096ae3ec6c8be47d906d1a0ba4de7f2ce78c615275c77301964a316e16c ${GF}/sora/Sora%5Bwght%5D.ttf /fonter/Sora.ttf
ADD --checksum=sha256:d636e4683231f931eda222d588e944d082bfd3bdba02f928bee461c0f185b251 ${GF}/lato/Lato-Regular.ttf /fonter/Lato-Regular.ttf
ADD --checksum=sha256:e399c44efe1387100531d26c7e4800c5d12251b890d6654a3098c7c679cb1786 ${GF}/lato/Lato-Italic.ttf /fonter/Lato-Italic.ttf
ADD --checksum=sha256:8a0aace75d33794eece4b28187bfc1df0bbd2888b5d8a56e01788c8d65d16be1 ${GF}/lato/Lato-Bold.ttf /fonter/Lato-Bold.ttf
ADD --checksum=sha256:62c1b7f0d2e74b45960154c3520efc337b553db0961bfdc950d5618334596cc8 ${GF}/lato/Lato-BoldItalic.ttf /fonter/Lato-BoldItalic.ttf
ADD --checksum=sha256:d7598e12c5dbef095ff8272cfc55da0250bd07fbdecbac8a530b9b277872a134 ${GF}/roboto/Roboto%5Bwdth%2Cwght%5D.ttf /fonter/Roboto.ttf
ADD --checksum=sha256:9725a847af6b460ffca162ae66d20dad48b01876137947180b42d7dcd7887182 ${GF}/roboto/Roboto-Italic%5Bwdth%2Cwght%5D.ttf /fonter/Roboto-Italic.ttf
ADD --checksum=sha256:0f7b311b2f3279e4eef9b2f968bcdbab6e28f4daeb1f049f4f278a902bcd82f7 ${GF}/montserrat/Montserrat%5Bwght%5D.ttf /fonter/Montserrat.ttf
ADD --checksum=sha256:51607f316bc020e59f03cbf51543eecffbea501c0b31d73e5b82927c5cca442c ${GF}/montserrat/Montserrat-Italic%5Bwght%5D.ttf /fonter/Montserrat-Italic.ttf
ADD --checksum=sha256:d0ed0e359e396af7ad05e73dffd11a3a4c326ea0d0283c56bd9361cb2cc86a96 ${GF}/merriweather/Merriweather%5Bopsz%2Cwdth%2Cwght%5D.ttf /fonter/Merriweather.ttf
ADD --checksum=sha256:f68a8f4989258679e4fbaf50aa42400132b5373c2d9d2514ba82ef6e85947a0b ${GF}/merriweather/Merriweather-Italic%5Bopsz%2Cwdth%2Cwght%5D.ttf /fonter/Merriweather-Italic.ttf
ADD --checksum=sha256:ef9512f92f6d579e5dc75af59a5a4b1b8b47d2eda89e00b954d44520e5369027 ${GF}/ebgaramond/EBGaramond%5Bwght%5D.ttf /fonter/EBGaramond.ttf
ADD --checksum=sha256:bba2c4499c93c9612b90b9825d32b07da52fce2fe57562a1eb6b833553f93c4e ${GF}/ebgaramond/EBGaramond-Italic%5Bwght%5D.ttf /fonter/EBGaramond-Italic.ttf
ADD --checksum=sha256:822a6621ccbe8d97d20ac88c1c41f5615c9c2c202eaa75f272cd452aac6475a7 ${GF}/lora/Lora%5Bwght%5D.ttf /fonter/Lora.ttf
ADD --checksum=sha256:22d8d8854b53807aa664ca34f2031a9ed57a1d0dea296b8b96cdd3aad937a2b3 ${GF}/lora/Lora-Italic%5Bwght%5D.ttf /fonter/Lora-Italic.ttf
ADD --checksum=sha256:4daecea457258c9ebeb8bc99ed3fd24353618bfad3ea4b93fa0b5d0468fc04e4 ${GF}/gelasio/Gelasio%5Bwght%5D.ttf /fonter/Gelasio.ttf
ADD --checksum=sha256:52559e845a4d33514e5f93bb9ae7dbeae1894a53f2c565a15f18af40cd337c09 ${GF}/gelasio/Gelasio-Italic%5Bwght%5D.ttf /fonter/Gelasio-Italic.ttf
ADD --checksum=sha256:97b2d4da6e3cb494b5a1e66ae176914d852ccabef49e0c02c0df25f3e39aca0b ${GF}/sourceserif4/SourceSerif4%5Bopsz%2Cwght%5D.ttf /fonter/SourceSerif4.ttf
ADD --checksum=sha256:15fbc7e4679489a501998c3669272637a6646388ef7e4bd77eebb5bf967a1f42 ${GF}/sourceserif4/SourceSerif4-Italic%5Bopsz%2Cwght%5D.ttf /fonter/SourceSerif4-Italic.ttf
ADD --checksum=sha256:042fe2cc0b933e328410d7acbd0aa6a1873dca5aef81875f4bc214b08825c7b9 ${GF}/sourcesans3/SourceSans3%5Bwght%5D.ttf /fonter/SourceSans3.ttf
ADD --checksum=sha256:39e3ab05ccd7cb94907c31005bb5bec1d5432f0b096a2b782976e217a540eb6c ${GF}/sourcesans3/SourceSans3-Italic%5Bwght%5D.ttf /fonter/SourceSans3-Italic.ttf
ADD --checksum=sha256:2cb2adb378a8f574213e23df697050b83c54c27df465a2015552740b2769a081 ${GF}/notosansmono/NotoSansMono%5Bwdth%2Cwght%5D.ttf /fonter/NotoSansMono.ttf
ADD --checksum=sha256:0985066662eb755ed3683ae5482a81a9195b49ce3f7e165cc2388b3dbece7dd7 ${GF}/ebgaramond/OFL.txt /fonter/lisenser/OFL-ebgaramond.txt
ADD --checksum=sha256:b393cb01867c919b44381512120dc3e4c954c7b47e2035c405f3a324799a4d29 ${GF}/gelasio/OFL.txt /fonter/lisenser/OFL-gelasio.txt
ADD --checksum=sha256:7e6b2818edbd8f6a01ae80641cc8f16a51080d08fb4e532be3a0b6f74adb07da ${GF}/ibmplexmono/OFL.txt /fonter/lisenser/OFL-ibmplexmono.txt
ADD --checksum=sha256:7e6b2818edbd8f6a01ae80641cc8f16a51080d08fb4e532be3a0b6f74adb07da ${GF}/ibmplexsans/OFL.txt /fonter/lisenser/OFL-ibmplexsans.txt
ADD --checksum=sha256:7e6b2818edbd8f6a01ae80641cc8f16a51080d08fb4e532be3a0b6f74adb07da ${GF}/ibmplexserif/OFL.txt /fonter/lisenser/OFL-ibmplexserif.txt
ADD --checksum=sha256:5b9321a4298cfeb6b34354164a1c3afc3db114569984c502b9b35d988fd58c57 ${GF}/inter/OFL.txt /fonter/lisenser/OFL-inter.txt
ADD --checksum=sha256:74ba064d03f1f1c4a952da936c3eb71866c34404916734de3cae73b34357e59e ${GF}/lato/OFL.txt /fonter/lisenser/OFL-lato.txt
ADD --checksum=sha256:1d9a970809ac804b582a6ce7f0ebc4e7fefcbfd7ff6299cad35ee656a21be716 ${GF}/lora/OFL.txt /fonter/lisenser/OFL-lora.txt
ADD --checksum=sha256:715bd349bfa6116f99e351e1548321dcfa25b91df65502d22ca8d624557697d2 ${GF}/merriweather/OFL.txt /fonter/lisenser/OFL-merriweather.txt
ADD --checksum=sha256:8b7141c03fa4f8d44e6345d5d4931709290f0f67875e452e95ac1fd3a027802e ${GF}/montserrat/OFL.txt /fonter/lisenser/OFL-montserrat.txt
ADD --checksum=sha256:cee9892f9f0cc8fe882c9e9537ee6a89621d86ee7ceaf70b02e2b2b1c25c061a ${GF}/notosansmono/OFL.txt /fonter/lisenser/OFL-notosansmono.txt
ADD --checksum=sha256:061402327a96aadb0bfb694a960ed289ecd38d383e396243831ab81feb109c41 ${GF}/roboto/OFL.txt /fonter/lisenser/OFL-roboto.txt
ADD --checksum=sha256:ba0b9729c9428ba79a0459ab8ec575791b51509dbec213e383d0316d37fec299 ${GF}/sora/OFL.txt /fonter/lisenser/OFL-sora.txt
ADD --checksum=sha256:09746787287a289323b0ec3cff4d1a4a801331b82b7207c1e186f5d26619a392 ${GF}/sourcesans3/OFL.txt /fonter/lisenser/OFL-sourcesans3.txt
ADD --checksum=sha256:5f94c3fd3a23131a417ab5a0c8452de57e70c3cfb9f604d88241f7065ebf9fd9 ${GF}/sourceserif4/OFL.txt /fonter/lisenser/OFL-sourceserif4.txt
COPY --from=motor /opt/collaboraoffice/share/fonts/truetype/fc_local.conf /motor/fc_local.conf
COPY motor/ /skjold-motor/
COPY --from=motor ${DIST}/branding.css ${DIST}/branding-desktop.css ${DIST}/branding-tablet.css ${DIST}/branding-mobile.css ${DIST}/cool.html /motor/
COPY tema/ /tema/
# Motorens regler først, Skjold-temaet etterpå (vinner). Temaet ligger i roten og i skjold/ (theme=skjold, som Drive
# sender). I skjold/ peker motorens egne bilder (images/…) én mappe opp. branding.js er Skjolds egne ikoner (ikoner.js),
# verktøylinja (linje.js) og rammen (branding.js) i én fil, siden motoren bare laster én.
# Motoren ber nettleseren beholde filene i 128 dager, og adressen følger bare motorens versjon. Derfor får temaet et
# avtrykk av innholdet i adressen (?v=…). Uten det kan en telefon vise det gamle temaet lenge etter en oppdatering.
RUN set -e; mkdir -p /ut/skjold; \
    for f in branding branding-desktop branding-tablet branding-mobile; do \
      cat /motor/$f.css > /ut/$f.css; \
      if [ "$f" = branding ]; then printf '\n/* ---- Skjold Kontor ---- */\n' >> /ut/$f.css; cat /tema/skjold.css >> /ut/$f.css; fi; \
      sed -E "s#url\((['\"]?)images/#url(\1../images/#g" /ut/$f.css > /ut/skjold/$f.css; \
    done; \
    cat /tema/ikoner.js /tema/linje.js /tema/branding.js > /ut/branding.js; cp /ut/branding.js /ut/skjold/branding.js; \
    for d in /ut /ut/skjold; do cp -r /tema/fonter /tema/bilder $d/; done; \
    v=$(cat /ut/branding.css /ut/branding.js | sha256sum | cut -c1-12); r='%SERVICE_ROOT%/browser/%VERSION%/skjold/branding'; \
    sed -e "s#<!--%BRANDING_CSS%-->#<link rel=\"stylesheet\" href=\"$r.css?v=$v\">#" \
        -e "s#<!--%BRANDING_JS%-->#<script src=\"$r.js?v=$v\"></script>#" /motor/cool.html > /ut/cool.html; \
    test "$(grep -c "skjold/branding.*?v=$v" /ut/cool.html)" = 2; \
    mkdir -p /data; \
    sed '/<\/fontconfig>/d' /motor/fc_local.conf > /fc_local.conf; \
    cat /skjold-motor/fonter.conf >> /fc_local.conf; \
    grep -q "^</fontconfig>" /fc_local.conf; \
    chmod -R a+rX /fonter; chmod 644 /fc_local.conf

FROM ${MOTOR}
ARG MOTOR
ARG DIST=/usr/share/coolwsd/browser/dist
COPY --from=bygg /bin/busybox /skjold/busybox
COPY --from=bygg /ut/ ${DIST}/
COPY --from=cloudflared /usr/local/bin/cloudflared /usr/bin/cloudflared
# Fontene og fonterstatningene (fc_local.conf leses av LibreOffice selv), og LibreOffice-standardene.
COPY --from=bygg /fc_local.conf /opt/collaboraoffice/share/fonts/truetype/fc_local.conf
COPY --from=bygg /fonter/ /opt/collaboraoffice/share/fonts/truetype/skjold/
COPY motor/skjold.xcd /opt/collaboraoffice/share/registry/skjold.xcd
# Koblingen til Skjold Cloud (instance_id, tunnel-token). Legg et volum her (Unraid: /mnt/user/appdata/skjold-kontor).
COPY --from=bygg --chown=1001:1001 /data /data
COPY start.sh sky.sh /skjold/
ENV SKJOLD_KONTOR_VERSJON=${MOTOR}
# start.sh starter som root bare for å gi /data til cool, og kjører så motoren som cool (som motorens eget image).
USER root
LABEL org.opencontainers.image.title="Skjold Kontor" \
      org.opencontainers.image.description="Dokument, Regneark og Presentasjon i Skjold Drive. Bygger på Collabora Online og LibreOffice (MPL-2.0)." \
      org.opencontainers.image.licenses="MPL-2.0"
EXPOSE 9980
# Helsesjekken fra motorens image kjører coolwsd som root (vi har USER root for start.sh), og den nekter: containeren
# sto alltid som «unhealthy». Spør heller motoren selv om den svarer. «-Y off»: spørsmålet går til containeren selv og
# skal aldri gjennom en mellomtjener (http_proxy), som ellers svarer 403 eller 405 for motoren.
HEALTHCHECK --interval=30s --timeout=10s --start-period=90s --retries=3 \
  CMD ["/skjold/busybox", "wget", "-Y", "off", "-q", "-O", "/dev/null", "http://127.0.0.1:9980/hosting/discovery"]
ENTRYPOINT ["/skjold/busybox", "sh", "/skjold/start.sh"]
