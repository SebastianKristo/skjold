/*
 * Skjold Kontor – egne strek-ikoner for båndet, menyene og statuslinja i redigeringsmotoren.
 *
 * Tegnet for Skjold (MIT), på et rutenett på 24 × 24 med runde ender og samme strektykkelse, så hele båndet får ett
 * rolig uttrykk. Ingen farger: ikonene følger teksten (lys i mørkt tema, mørk i lyst tema).
 *
 * Slik virker det: motoren henter hvert ikon med app.LOUtil.getImageURL('lc_<kommando>.svg'). Den byttes ut her, så
 * kommandoene som finnes under, får Skjolds ikon. Resten beholder motorens ikon, men i gråtoner (skjold.css), så de
 * ikke stikker seg ut. Finnes ikke grepet (en annen motorversjon), skjer ingenting.
 * Legges foran branding.js i samme fil (Dockerfile).
 */
var skjoldIkoner = (function () {
  var SIDE = '<path d="M6.5 3.5h7l4 4v13h-11z"/><path d="M13.5 3.5v4h4"/>';
  var ARK = '<rect x="5" y="3.5" width="14" height="17" rx="1.5"/>';
  var RUTE = '<rect x="3.5" y="4" width="17" height="16" rx="1.5"/>';
  var BOBLE = '<path d="M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-7l-4.5 3.5v-3.5H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5z"/>';
  var LUPE = '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>';
  var LAGRE = '<path d="M5 3.5h11l3.5 3.5v12a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 5 3.5z"/><path d="M7.5 3.5v5h8v-5M7.5 20.5v-6h9v6"/>';
  var I = {
    // utklipp og formatering
    paste: '<rect x="5" y="4.5" width="14" height="16.5" rx="2"/><rect x="9" y="2.8" width="6" height="3.6" rx="1"/><path d="M9 11h6M9 14.5h4"/>',
    cut: '<circle cx="6.5" cy="17.5" r="2.8"/><circle cx="17.5" cy="17.5" r="2.8"/><path d="M8.6 15.6 18 4M15.4 15.6 6 4"/>',
    copy: '<rect x="8.5" y="8.5" width="11.5" height="12" rx="2"/><path d="M15.5 8.5v-3a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2V14a2 2 0 0 0 2 2h2.5"/>',
    formatpaintbrush: '<rect x="4" y="3.5" width="13" height="5" rx="1.5"/><path d="M17 6h2.5v4.5H11v3"/><rect x="9.5" y="13.5" width="3" height="7" rx="1"/>',
    bold: '<path d="M7 4.5h5.5a3.75 3.75 0 0 1 0 7.5H7zM7 12h6.5a4 4 0 0 1 0 8H7z" stroke-width="2"/>',
    italic: '<path d="M10 4.5h8M6 19.5h8M14.5 4.5l-5 15"/>',
    underline: '<path d="M7 4v7a5 5 0 0 0 10 0V4M5 20.5h14"/>',
    strikeout: '<path d="M16.5 7c-.7-1.6-2.3-2.6-4.5-2.6-2.8 0-4.5 1.4-4.5 3.3 0 1.4.8 2.3 2 2.9M15.6 14c.6.6.9 1.3.9 2 0 2.2-2 3.6-4.5 3.6-2.4 0-4.2-1-5-2.8M4 12h16"/>',
    subscript: '<path d="m4 6 8 10M12 6 4 16"/><path d="M15.5 15c0-1 .8-1.7 1.9-1.7s1.9.7 1.9 1.6c0 1.7-3.8 2.6-3.8 4.6h3.9"/>',
    superscript: '<path d="m4 8 8 10M12 8 4 18"/><path d="M15.5 5.5c0-1 .8-1.7 1.9-1.7s1.9.7 1.9 1.6c0 1.7-3.8 2.6-3.8 4.6h3.9"/>',
    grow: '<path d="m3 19 5-14 5 14M4.8 14h6.4M16 8.5l2.5-2.5L21 8.5"/>',
    shrink: '<path d="m3 19 5-14 5 14M4.8 14h6.4M16 6l2.5 2.5L21 6"/>',
    resetattributes: '<path d="M5 5h11M10.5 5 7.5 19M14 14l6 6M20 14l-6 6"/>',
    color: '<path d="m6.5 16.5 5.5-12 5.5 12M8.6 12h6.8"/><path d="M4.5 20.5h15"/>',
    charbackcolor: '<path d="m9.5 14.5-2.5 2.5v2.5h3l2.5-2.5"/><path d="m9.5 14.5 7-10 3.5 3.5-7.5 6.5z"/><path d="M4 21h16"/>',
    defaultbullet: '<circle cx="5" cy="6.5" r=".9" fill="currentColor"/><circle cx="5" cy="12" r=".9" fill="currentColor"/><circle cx="5" cy="17.5" r=".9" fill="currentColor"/><path d="M9.5 6.5H20M9.5 12H20M9.5 17.5H20"/>',
    defaultnumbering: '<path d="M10.5 6.5H20M10.5 12H20M10.5 17.5H20"/><path d="M4.5 5.2 6 4.5v4"/><path d="M4.3 14.2c.3-.6.9-.9 1.5-.9.8 0 1.4.5 1.4 1.2 0 1.2-2.9 1.7-2.9 3.2h3"/>',
    setoutline: '<path d="M4 6h2M9 6h11M7 12h2M12 12h8M10 18h2M15 18h5"/>',
    incrementindent: '<path d="M4 4.5h16M11 9.5h9M11 14.5h9M4 19.5h16M4 9l3 3-3 3"/>',
    decrementindent: '<path d="M4 4.5h16M11 9.5h9M11 14.5h9M4 19.5h16M7 9l-3 3 3 3"/>',
    leftpara: '<path d="M4 5h16M4 10h10M4 15h16M4 20h10"/>',
    centerpara: '<path d="M4 5h16M7 10h10M4 15h16M7 20h10"/>',
    rightpara: '<path d="M4 5h16M10 10h10M4 15h16M10 20h10"/>',
    justifypara: '<path d="M4 5h16M4 10h16M4 15h16M4 20h16"/>',
    linespacing: '<path d="M11 5.5h9M11 12h9M11 18.5h9M6 4v16M3.5 6.5 6 4l2.5 2.5M3.5 17.5 6 20l2.5-2.5"/>',
    backgroundcolor: '<path d="m5 11 6.5-6.5 7 7L12 18a1.5 1.5 0 0 1-2 0l-5-5a1.5 1.5 0 0 1 0-2z"/><path d="M5.5 11.5H18M20 15s1.5 2 1.5 3a1.5 1.5 0 0 1-3 0c0-1 1.5-3 1.5-3z"/>',
    setborderstyle: '<rect x="4" y="4" width="16" height="16" rx="1" stroke-dasharray="2 2.4"/><path d="M4 20h16"/>',
    controlcodes: '<path d="M10.5 20V4.5M15.5 20V4.5M19 4.5H9.5a4.25 4.25 0 0 0 0 8.5h1"/>',
    sortascending: '<path d="M7 4v16M4 17l3 3 3-3M13.5 6h7M13.5 11h5M13.5 16h3"/>',
    sortdescending: '<path d="M7 4v16M4 17l3 3 3-3M13.5 6h3M13.5 11h5M13.5 16h7"/>',
    // sett inn
    insertpagebreak: '<path d="M6 9V4.5h12V9M6 15v4.5h12V15M3.5 12h2M8 12h2M12 12h2M16 12h2M20 12h.5"/>',
    inserttable: '<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10M15 9.5v10"/>',
    insertgraphic: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m4 18 5.5-5 4 3.5 2.5-2 4.5 4"/>',
    insertobjectchart: '<path d="M4 20h16M7 20v-6M12 20V6M17 20v-9"/>',
    hyperlinkdialog: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7L11.5 6.8"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5"/>',
    insertannotation: BOBLE + '<path d="M12 7.8v5M9.5 10.3h5"/>',
    insertpageheader: ARK + '<path d="M5 8.5h14M8 12.5h8M8 15.5h5"/>',
    insertpagefooter: ARK + '<path d="M5 15.5h14M8 7.5h8M8 10.5h5"/>',
    headerandfooter: ARK + '<path d="M5 7.5h14M5 16.5h14"/>',
    pagenumberwizard: ARK + '<path d="m10.5 9-1 7M14.5 9l-1 7M8.5 11.3h7M8 13.8h7"/>',
    drawtext: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M8.5 8.5h7M12 8.5v7.5"/>',
    fontworkgalleryfloater: '<path d="M4 19c2.5-1 3.5-13 7-13 2.5 0 2 9 4.5 9 1.5 0 2.5-2.5 4.5-4"/><path d="M6 13.5h6"/>',
    charmapcontrol: '<path d="M5 19.5h4v-2.2A6.5 6.5 0 1 1 15 17.3v2.2h4"/>',
    insertobjectstarmath: '<path d="M5 7.5h14M9 7.5V19M15 7.5v9.5a2 2 0 0 0 3 1.5"/>',
    insertfieldctrl: '<path d="M8 5.5c-1.5 0-2 .7-2 2v2.3c0 1-.6 2.2-1.5 2.2.9 0 1.5 1.2 1.5 2.2v2.3c0 1.3.5 2 2 2M16 5.5c1.5 0 2 .7 2 2v2.3c0 1 .6 2.2 1.5 2.2-.9 0-1.5 1.2-1.5 2.2v2.3c0 1.3-.5 2-2 2"/>',
    insertmultiindex: '<path d="M4 5.5h2M9 5.5h11M6 10.5h2M11 10.5h9M6 15.5h2M11 15.5h9M4 20h2M9 20h11"/>',
    insertfootnote: '<path d="M4 6h10M4 10.5h10M4 15h6"/><path d="M17.5 4.8 19 4v5"/><path d="M4 20h16" stroke-dasharray="2 2"/>',
    insertendnote: '<path d="M4 6h16M4 10.5h16"/><path d="M4 16h10" stroke-dasharray="2 2"/><path d="M17.5 15.3 19 14.5v5"/>',
    insertbookmark: '<path d="M7 3.5h10v17l-5-3.5-5 3.5z"/>',
    insertreferencefield: '<rect x="3.5" y="4" width="10" height="13" rx="1.5"/><path d="M16 10.5h5M19 8.5l2 2-2 2M7 20h14"/>',
    insertcaptiondialog: '<rect x="4" y="3.5" width="16" height="11" rx="1.5"/><path d="m4.5 13 4.5-4 3.5 3 2.5-2 4.5 3.5M6 18h12M8 21h8"/>',
    basicshapes: '<circle cx="9" cy="9.5" r="5.5"/><rect x="11.5" y="11.5" width="9" height="9" rx="1.5"/>',
    line: '<path d="M5 19 19 5"/>',
    insertsection: '<path d="M4 6.5h16M4 17.5h16"/><path d="M4 12h16" stroke-dasharray="2 2"/>',
    insertframe: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><rect x="7.5" y="7.5" width="9" height="9" rx="1"/>',
    insertdatefield: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    // oppsett
    pagedialog: ARK + '<rect x="8.5" y="7.5" width="7" height="9" stroke-dasharray="1.8 1.8"/>',
    pagemargin: ARK + '<path d="M5 7.5h14M5 16.5h14M8.5 3.5v17M15.5 3.5v17" stroke-dasharray="1.6 1.8"/>',
    orientation: '<rect x="3.5" y="7" width="13" height="10" rx="1.5"/><path d="M19.5 9.5V6a2 2 0 0 0-2-2H14M16 2l-2 2 2 2"/>',
    pagesize: ARK + '<path d="M9 9.5h6M9 13h6M9 16.5h3"/>',
    formatcolumns: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M12 4v16M6.5 8h3M6.5 11h3M6.5 14h3M14.5 8h3M14.5 11h3M14.5 14h3"/>',
    hyphenate: '<path d="M4 6.5h16M4 12h11M17.5 12H20M4 17.5h9"/>',
    linenumberingdialog: '<path d="M10.5 6.5H20M10.5 12H20M10.5 17.5H20"/><path d="M4.5 5.2 6 4.5v4"/><path d="M4.3 14.2c.3-.6.9-.9 1.5-.9.8 0 1.4.5 1.4 1.2 0 1.2-2.9 1.7-2.9 3.2h3"/>',
    watermark: ARK + '<path d="m8 16 8-8" stroke-dasharray="2 2"/>',
    themedialog: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.4-1.1-1.8-1.1-3 0-1 .8-1.8 1.8-1.8h2.2A3.8 3.8 0 0 0 20.5 10C20.5 6.4 16.7 3.5 12 3.5z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7.5" r="1"/><circle cx="14.5" cy="7.5" r="1"/>',
    // korrektur
    spellingandgrammardialog: '<path d="m4 15 3.5-10L11 15M5.2 11.8h4.6"/><path d="m11.5 17 3 3 6-7"/>',
    thesaurusdialog: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z"/>',
    wordcountdialog: '<path d="M4 6h9M4 10h9M4 14h5"/><path d="M14.5 14h6M14.5 17.5h6M17 12l-1 8M20 12l-1 8"/>',
    trackchanges: '<path d="M13 3.5H6.5A1.5 1.5 0 0 0 5 5v14a1.5 1.5 0 0 0 1.5 1.5h4"/><path d="m14 20 .7-3 4.8-4.9a1.6 1.6 0 0 1 2.3 2.3L17 19.3z"/><path d="M8 8h6M8 11.5h4"/>',
    accepttrackedchange: '<path d="M5 12.5 9.5 17 19 7.5"/>',
    rejecttrackedchange: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    nexttrackedchange: '<path d="m9 6 6 6-6 6"/>',
    prevrecord: '<path d="m15 6-6 6 6 6"/>',
    comparedocuments: '<rect x="3.5" y="4" width="8" height="13" rx="1.2"/><rect x="12.5" y="7" width="8" height="13" rx="1.2"/>',
    protect: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5v-3a4 4 0 0 1 8 0v3"/>',
    deletecomment: BOBLE + '<path d="m9.8 8.3 4.4 4.4M14.2 8.3l-4.4 4.4"/>',
    showresolvedannotations: BOBLE + '<path d="m8.8 10.5 2.2 2.2 4.2-4.2"/>',
    translate: '<path d="M4 6h8M8 4v2M5.5 6c.5 3 2.5 5.5 5.5 7M10.5 6c-.5 3-2.5 6-6 8"/><path d="m12.5 20 3.5-8 3.5 8M13.6 17.5h4.8"/>',
    languagemenu: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z"/>',
    accessibilitycheck: '<circle cx="12" cy="4.8" r="1.7"/><path d="M5 8.5c2.5.8 4.5 1 7 1s4.5-.2 7-1M12 9.5v4.5M12 14l-3 6.5M12 14l3 6.5"/>',
    // visning
    navigator: '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
    ruler: '<rect x="2.5" y="8" width="19" height="8" rx="1.5"/><path d="M6 8v3M9.5 8v2M13 8v3M16.5 8v2"/>',
    zoom: LUPE + '<path d="M8 10.5h5M10.5 8v5"/>',
    zoomminus: LUPE + '<path d="M8 10.5h5"/>',
    fullscreen: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    sidebar: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M14.5 4.5v15"/>',
    browseview: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z"/>',
    printlayout: SIDE + '<path d="M9 11h6M9 14h6M9 17h4"/>',
    // fil og felles
    undo: '<path d="M9 14 4.5 9.5 9 5"/><path d="M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-3"/>',
    redo: '<path d="m15 14 4.5-4.5L15 5"/><path d="M19.5 9.5H10a5.5 5.5 0 0 0 0 11h3"/>',
    save: LAGRE,
    saveas: LAGRE + '<path d="M18.5 16.5h3M20 15v3"/>',
    print: '<path d="M6.5 9V3.5h11V9"/><rect x="3.5" y="9" width="17" height="7.5" rx="1.5"/><path d="M6.5 14h11v6.5h-11z"/>',
    exportpdf: SIDE + '<path d="M12 10v6.5M9.5 14l2.5 2.5 2.5-2.5"/>',
    open: '<path d="M3.5 7.5V6A1.5 1.5 0 0 1 5 4.5h4l2 2h8A1.5 1.5 0 0 1 20.5 8v1"/><path d="M3.5 19.5 6 10.5h16l-2.5 9z"/>',
    recsearch: LUPE,
    searchreplace: LUPE + '<path d="M18 3.5v4h-4"/>',
    selectall: '<rect x="4" y="4" width="16" height="16" rx="1.5" stroke-dasharray="2.5 2.5"/>',
    // regneark
    autosum: '<path d="M18 5.5V4H6l6.5 8L6 20h12v-1.5"/>',
    functiondialog: '<path d="M10.5 5.5c-1-1.5-3.5-1.2-3.8 1L5.5 18.5c-.3 2-2.5 2.3-3.3 1M4.5 10h5.5"/><path d="m13 11 7 8.5M20 11l-7 8.5"/>',
    datafilterautofilter: '<path d="M4 5h16l-6.2 7.5V19l-3.6 1.5v-8z"/>',
    datafilterstandardfilter: '<path d="M4 5h16l-6.2 7.5V19l-3.6 1.5v-8z"/><path d="M17 15h4M17 18.5h4"/>',
    mergecells: '<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M8 12h8M13.5 9.5 16 12l-2.5 2.5M10.5 9.5 8 12l2.5 2.5"/>',
    wraptext: '<path d="M4 6h16M4 12h13a3 3 0 0 1 0 6h-4M15 16l-2 2 2 2M4 18h5"/>',
    numberformatcurrency: '<ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>',
    numberformatpercent: '<path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.3"/><circle cx="17" cy="17" r="2.3"/>',
    numberformatincdecimals: '<circle cx="4.5" cy="18" r=".9" fill="currentColor"/><rect x="7" y="11" width="4.5" height="8" rx="2.2"/><rect x="14" y="11" width="4.5" height="8" rx="2.2"/><path d="M13 5h8M18.5 2.5 21 5l-2.5 2.5"/>',
    numberformatdecdecimals: '<circle cx="4.5" cy="18" r=".9" fill="currentColor"/><rect x="7" y="11" width="4.5" height="8" rx="2.2"/><rect x="14" y="11" width="4.5" height="8" rx="2.2"/><path d="M21 5h-8M15.5 2.5 13 5l2.5 2.5"/>',
    numberformatstandard: '<path d="M5 9.5h14M5 14.5h14M10 5l-1.5 14M15.5 5 14 19"/>',
    numberformatdate: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    conditionalformatmenu: RUTE + '<path d="M3.5 9.5h17M3.5 15h17M10 4v16"/><path d="M13 12.2h4.5" stroke-width="3"/>',
    insertrowsbefore: '<path d="M4 6h16M4 18h16M12 9v6M9 12h6"/>',
    insertcolumnsbefore: '<path d="M6 4v16M18 4v16M12 9v6M9 12h6"/>',
    deleterows: '<path d="M4 6h16M4 18h16M9 12h6"/>',
    deletecolumns: '<path d="M6 4v16M18 4v16M9 12h6"/>',
    freezepanes: RUTE + '<path d="M3.5 9h17M9 4v16" stroke-width="2.2"/>',
    togglesheetgrid: RUTE + '<path d="M3.5 9.3h17M3.5 14.7h17M9.2 4v16M14.8 4v16"/>',
    validation: '<rect x="3.5" y="5" width="11" height="14" rx="1.5"/><path d="m13 14 2.5 2.5L21 11"/>',
    group: '<path d="M8 4H5.5v16H8M16 4h2.5v16H16M10 9h4M10 12h4M10 15h4"/>',
    ungroup: '<path d="M8 4H5.5v16H8M16 4h2.5v16H16M10 12h4"/>',
    definename: '<path d="M3.5 12.5V5A1.5 1.5 0 0 1 5 3.5h7.5l8.5 8.5-9 9z"/><circle cx="8" cy="8" r="1.4"/>',
    datapilotrun: RUTE + '<path d="M9 4v16M3.5 9.5h17M13 13.5h4.5V18"/>',
    calculate: '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M8 7.5h8v3H8z"/><circle cx="8.8" cy="14" r=".8" fill="currentColor"/><circle cx="12" cy="14" r=".8" fill="currentColor"/><circle cx="15.2" cy="14" r=".8" fill="currentColor"/><circle cx="8.8" cy="17.3" r=".8" fill="currentColor"/><circle cx="12" cy="17.3" r=".8" fill="currentColor"/><circle cx="15.2" cy="17.3" r=".8" fill="currentColor"/>',
    insertsparkline: '<path d="M3.5 15 8 10l4 3 4.5-6 4 4"/><path d="M3.5 20h17"/>',
    traceprecedents: RUTE + '<path d="M7 15.5 15 9.5M15 9.5h-3.5M15 9.5V13"/>',
    tracedependents: RUTE + '<path d="M17 15.5 9 9.5M9 9.5h3.5M9 9.5V13"/>',
    alignup: '<path d="M4 4h16M12 20V8M8 12l4-4 4 4"/>',
    alignvcenter: '<path d="M4 12h16M12 3v5M12 21v-5M9 5.5l3 2.5 3-2.5M9 18.5l3-2.5 3 2.5"/>',
    aligndown: '<path d="M4 20h16M12 4v12M8 12l4 4 4-4"/>',
    insertcell: RUTE + '<path d="M12 8.5v7M8.5 12h7"/>',
    sheetinsert: '<path d="M12 5v14M5 12h14"/>',
    // presentasjon (det vanligste)
    insertpage: '<rect x="3.5" y="5" width="17" height="11" rx="1.5"/><path d="M12 8v5M9.5 10.5h5M9 20h6M12 16v4"/>',
    presentation: '<path d="M3.5 4.5h17M5 4.5v10a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5v-10M12 16v4M9 20h6"/><path d="m10.5 8 4 2.3-4 2.2z"/>',
  };
  // Samme ikon for flere kommandoer.
  var SAMME = {
    outlinebullet: 'setoutline', formatbulletsmenu: 'defaultbullet', formatnumberingmenu: 'defaultnumbering',
    insertbreak: 'insertpagebreak', insertpagebreakmenu: 'insertpagebreak', inserttablemenu: 'inserttable', tabledialog: 'inserttable',
    insertimage: 'insertgraphic', insertgraphicmenu: 'insertgraphic', insertobjectchartfromfile: 'insertobjectchart',
    hyperlinkdialog2: 'hyperlinkdialog', inserthyperlink: 'hyperlinkdialog', insertcomment: 'insertannotation',
    textbox: 'drawtext', inserttextbox: 'drawtext', fontworkgallery: 'fontworkgalleryfloater', insertsymbol: 'charmapcontrol',
    specialcharacter: 'charmapcontrol', insertformula: 'insertobjectstarmath', insertmath: 'insertobjectstarmath',
    insertindexesentry: 'insertmultiindex', inserttoc: 'insertmultiindex', updateallindexes: 'insertmultiindex',
    footnotedialog: 'insertfootnote', insertfootnotemenu: 'insertfootnote', setreference: 'insertreferencefield',
    insertcrossreference: 'insertreferencefield', shapes: 'basicshapes', basicshapesellipse: 'basicshapes',
    pagesetup: 'pagedialog', pagemarginmenu: 'pagemargin', toggleorientation: 'orientation', orientationmenu: 'orientation',
    attributepagesize: 'pagesize', pagesizemenu: 'pagesize', pagecolumntype: 'formatcolumns', columnsmenu: 'formatcolumns',
    spellingdialog: 'spellingandgrammardialog', spelldialog: 'spellingandgrammardialog', spellonline: 'spellingandgrammardialog',
    trackchangesbar: 'trackchanges', showtrackedchanges: 'trackchanges', acceptalltrackedchanges: 'accepttrackedchange',
    acceptchanges: 'accepttrackedchange', rejectalltrackedchanges: 'rejecttrackedchange', previoustrackedchange: 'prevrecord',
    nextannotation: 'nexttrackedchange', previousannotation: 'prevrecord', protectdocument: 'protect', protecttrackedchanges: 'protect',
    deleteallannotation: 'deletecomment', deleteannotation: 'deletecomment', languagestatusmenu: 'languagemenu',
    morelanguages: 'languagemenu', showruler: 'ruler', zoomplus: 'zoom', zoomoptimal: 'zoom', zoom100percent: 'zoom',
    sidebardeck: 'sidebar', togglesidebar: 'sidebar', navigatordeck: 'navigator', normalviewmode: 'printlayout',
    exportas: 'exportpdf', exportdirecttopdf: 'exportpdf', downloadas: 'exportpdf', saveacopy: 'saveas', closedoc: 'open',
    searchdialog: 'searchreplace', findreplace: 'searchreplace', autosummenu: 'autosum', insertfunction: 'functiondialog',
    datasort: 'sortascending', tablesort: 'sortascending', datafilterspecialfilter: 'datafilterstandardfilter',
    datafilterremovefilter: 'datafilterautofilter', mergecellsmenu: 'mergecells', togglemergecells: 'mergecells',
    wraptextmenu: 'wraptext', numberformatdecimal: 'numberformatstandard', numberformatthousands: 'numberformatstandard',
    numberformatmenu: 'numberformatstandard', conditionalformatdialog: 'conditionalformatmenu', conditionalformateasy: 'conditionalformatmenu',
    insertrowsafter: 'insertrowsbefore', insertrows: 'insertrowsbefore', insertcolumnsafter: 'insertcolumnsbefore',
    insertcolumns: 'insertcolumnsbefore', deletecell: 'deleterows', freezepanesfirstrow: 'freezepanes', freezepanesfirstcolumn: 'freezepanes',
    freezepanesmenu: 'freezepanes', datavalidation: 'validation', groupoutlinemenu: 'group', insertname: 'definename',
    namemanager: 'definename', addname: 'definename', insertpivottable: 'datapilotrun', recalcpivottable: 'datapilotrun',
    calculatehard: 'calculate', calculatenow: 'calculate', cellverttop: 'alignup', cellvertcenter: 'alignvcenter',
    cellvertbottom: 'aligndown', aligntop: 'alignup', alignmiddle: 'alignvcenter', alignbottom: 'aligndown',
    insertcellsmenu: 'insertcell', newslide: 'insertpage', insertslide: 'insertpage', presentationcurrentslide: 'presentation',
    slideshow: 'presentation', duplicatepage: 'insertpage', formatpaintbrushmenu: 'formatpaintbrush', fontcolor: 'color',
    pasteunformatted: 'paste', pastespecial: 'paste', clearoutline: 'ungroup',
  };
  function navn(fil) {
    var m = /^lc_(.+)\.svg$/.exec(String(fil || ''));
    if (!m) return null;
    var n = m[1];
    if (I[n]) return n;
    if (SAMME[n]) return SAMME[n];
    return null;
  }
  var lager = {};
  function adresse(n, mørk) {
    var nøkkel = n + (mørk ? ':m' : ':l');
    if (lager[nøkkel]) return lager[nøkkel];
    var farge = mørk ? '#e7e7e2' : '#2b2b29';
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="' + farge +
      '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" color="' + farge + '">' + I[n] + '</svg>';
    return (lager[nøkkel] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
  }
  function mørkt() {
    try {
      return !!window.prefs.getBoolean('darkTheme');
    } catch (e) {
      return document.documentElement.getAttribute('data-theme') === 'dark';
    }
  }
  // Bytt ut motorens ikonoppslag. Branding-fila lastes før motorens bundle.js (som er «defer»), så grepet finnes
  // først ved DOMContentLoaded. Båndet tegnes etter at dokumentet er lastet, altså etterpå.
  function koble() {
    var u = window.app && window.app.LOUtil;
    if (!u || typeof u.getImageURL !== 'function' || u.getImageURL.skjold) return;
    var motorens = u.getImageURL;
    var vår = function (fil) {
      var n = navn(fil);
      return n ? adresse(n, mørkt()) : motorens.apply(this, arguments);
    };
    vår.skjold = true;
    u.getImageURL = vår;
    document.documentElement.classList.add('skjold-ikoner');
  }
  koble();
  document.addEventListener('DOMContentLoaded', koble);
  window.addEventListener('load', koble);
  return { navn: navn, adresse: adresse, alle: I };
})();
