import SwiftUI
import UIKit

// Velkomsten og paringen mot Skjold OS, på iPhone, iPad og Mac (Mac Catalyst).

private final class StudioNoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

/// Serveren svarte med en annen status enn 200 eller 202. Bare statusen tas med, aldri innholdet.
private struct StudioStatus: Error { let status: Int }

private struct StudioChallenge: Identifiable {
    let id: String
    let code: String
    let proof: String
    let approval: URL
    let cloud: URL
    let end: Date
}

@MainActor
struct StudioIntro: ViewModifier {
    let enabled: Bool
    let adopt: @MainActor (URL,String,String) async throws -> Void
    @State private var challenge: StudioChallenge?
    @State private var problem = false
    @State private var message = ""
    let demo: () -> Void
    /// «Andre måter å komme i gang på»: appens øvrige innloggingsvalg.
    let other: () -> Void
    @State private var work: Task<Void,Never>?

    private func request(_ url: URL, _ body: [String:String]? = nil, bearer: String? = nil) async throws -> [String:String] {
        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        let session = URLSession(configuration: config, delegate: StudioNoRedirect(), delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        var req = URLRequest(url: url,timeoutInterval: 12)
        if let body {
            req.httpMethod = "POST"
            req.httpBody = try JSONEncoder().encode(body)
            req.setValue("application/json",forHTTPHeaderField:"Content-Type")
        }
        if let bearer { req.setValue("Bearer "+bearer,forHTTPHeaderField:"Authorization") }
        let (data,response) = try await session.data(for:req)
        guard let status = (response as? HTTPURLResponse)?.statusCode else { throw SkjoldFeil.ugyldigSvar }
        guard [200,202].contains(status) else { throw StudioStatus(status:status) }
        guard let payload = (try? JSONSerialization.jsonObject(with:data)) as? [String:Any] else { throw SkjoldFeil.ugyldigSvar }
        return payload.compactMapValues { $0 as? String }
    }

    private func fail(_ feil: SkjoldFeil) {
        message=feil.melding
        problem=true
    }

    /// Feilen fra kontrakten. [henter] er sant når appen henter tilgangen, usant ved starten av paringen.
    private func feil(_ error: Error, henter: Bool) -> SkjoldFeil {
        if let kjent=error as? SkjoldFeil { return kjent }
        if let svar=error as? StudioStatus { return henter ? SkjoldFeil.fraHenting(svar.status) : SkjoldFeil.fraStart(svar.status) }
        if let nett=error as? URLError, nett.code != .badServerResponse, nett.code != .badURL { return .ingenKontakt }
        return .ugyldigSvar
    }

    private func receive(_ message:String) {
        guard let target = URL(string:message), target.scheme=="https", target.host != nil else { fail(.ugyldigAdresse);return }
        work?.cancel()
        work=Task { @MainActor in
            do {
                guard var parts=URLComponents(url:target,resolvingAgainstBaseURL:false) else { throw URLError(.badURL) }
                parts.path=""; parts.fragment=nil
                guard let base=parts.url else { throw URLError(.badURL) }
                let response=try await request(base.appendingPathComponent(SkjoldPlassholder.parStart),["app":SkjoldPlassholder.tjenestenavn])
                guard let ref=response["ref"],ref.count==32,ref.allSatisfy({$0.isHexDigit}),
                      let code=response["code"], code.count==6,code.allSatisfy({$0.isNumber}),
                      let proof=response["proof"] else { throw URLError(.badServerResponse) }
                parts.path=SkjoldPlassholder.parGodkjenn;parts.fragment=SkjoldPlassholder.parFragment+ref
                guard let url=parts.url else { throw URLError(.badURL) }
                try Task.checkCancellation()
                challenge=StudioChallenge(id:ref,code:code,proof:proof,approval:url,cloud:base,end:Date().addingTimeInterval(SkjoldKontrakt.paringSekunder))
            } catch { if !Task.isCancelled { fail(feil(error,henter:false)) } }
        }
    }

    private func approve(_ item:StudioChallenge) {
        work=Task { @MainActor in
            // Tjenesten svarer 401 eller 403 når appen ikke har tilgang. Fra paringen betyr 401 «utløpt».
            var tjeneste=false
            do {
                guard await UIApplication.shared.open(item.approval) else { throw SkjoldFeil.ugyldigAdresse }
                while Date()<item.end {
                    try await Task.sleep(nanoseconds:1_800_000_000)
                    guard UIApplication.shared.applicationState == .active else { continue }
                    let reply:[String:String]
                    do { reply=try await request(item.cloud.appendingPathComponent(SkjoldPlassholder.parHent),["ref":item.id,"proof":item.proof]) }
                    // Et nettbrudd teller som å vente. Fristen avgjør.
                    catch let nett as URLError where nett.code != .badServerResponse { continue }
                    guard let token=reply["token"] else { continue }
                    guard reply["app"]==SkjoldPlassholder.tjenestenavn,token.hasPrefix("skm_"),token.count==68,
                          var parts=URLComponents(url:item.cloud,resolvingAgainstBaseURL:false) else { throw URLError(.badServerResponse) }
                    parts.port=SkjoldPlassholder.tjenesteport
                    guard let service=parts.url else { throw URLError(.badURL) }
                    tjeneste=true
                    let me=try await request(service.appendingPathComponent(SkjoldPlassholder.tjenesteMeg),bearer:token)
                    guard me["app"]==SkjoldPlassholder.tjenestenavn,let id=me["id"] else { throw URLError(.badServerResponse) }
                    try Task.checkCancellation()
                    try await adopt(service,token,id)

                    return
                }
                fail(.utlopt)
            } catch {
                guard !Task.isCancelled else { return }
                if tjeneste, let svar=error as? StudioStatus, [401,403].contains(svar.status) { fail(.ikkeTilgang) }
                else { fail(feil(error,henter:true)) }
            }
        }
    }
    func body(content: Content) -> some View {
        ZStack {
            if !enabled { content }
            if enabled {
                StudioPage(done:receive,demo:demo,other:other)
                    .onDisappear { work?.cancel() }
                    .alert(item:$challenge) { item in
                        Alert(title:Text("Koden din er "+item.code),
                              message:Text("Skriv inn koden på "+(item.cloud.host ?? "")+" og gå tilbake til Torden innen tre minutter."),
                              primaryButton:.default(Text("Åpne Skjold OS")){approve(item)},
                              secondaryButton:.cancel(Text("Avbryt")))
                    }
                    .alert("Kunne ikke koble til",isPresented:$problem){Button("OK"){}}
                    message:{Text(message)}
            }
        }
    }
}


private struct StudioPage: View {
    let done: (String) -> Void
    let demo: () -> Void
    let other: () -> Void
    @State private var editing = false
    @State private var address = ""
    @State private var invalid = false
    @State private var slide: CGFloat = 0
    @Environment(\.accessibilityReduceMotion) private var reduce
    @AppStorage(SkjoldDeltDomene.osNokkel) private var remembered = ""
    private let title = "Torden"
    private let lines = ["Været","der du","er"]
    private let accent = Color(red: 0.2, green: 0.61, blue: 1)
    private let ink = Color(red:0.06,green:0.06,blue:0.10)

    private func connect() {
        let input = address.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !input.isEmpty, !input.contains("\\"), !input.contains("%"),
              var parts = URLComponents(string: input.contains("://") ? input : "https://"+input),
              parts.scheme == "https", let host = parts.host, !host.isEmpty,
              parts.user == nil, parts.password == nil, parts.query == nil, parts.fragment == nil,
              ["","/"].contains(parts.path), (1...65535).contains(parts.port ?? 443),
              let url = parts.url else { invalid=true; return }
        parts.path=SkjoldPlassholder.parGodkjenn
        parts.fragment="connect"
        guard let target=parts.url else { invalid=true;return }
        remembered=url.absoluteString
        // Domenet skrives én gang: de andre Skjold-appene på enheten leser det fra den delte nøkkelringen.
        if parts.port == nil { SkjoldDeltDomene.lagre(host) }
        invalid=false
        done(target.absoluteString)
    }

    private func heading(_ size: CGFloat) -> some View {
        VStack(alignment:.leading,spacing:1) {
            HStack {
                Text(lines[0])
                Group { Image(systemName:"sun.max.fill") }
                    .font(.system(size:size*0.56,weight:.bold))
                    .foregroundStyle(ink).frame(width:size*2.1,height:size*0.88)
                    .background(.white,in:Capsule())
            }
            HStack {
                Image(systemName:"umbrella.fill").font(.system(size:size*0.5,weight:.bold))
                    .foregroundStyle(ink).frame(width:size*0.9,height:size*0.9).background(accent,in:Circle())
                Text(lines[1])
            }
            Text(lines[2])
        }.font(.system(size:size,weight:.semibold)).tracking(-size*0.055)
         .lineLimit(1).minimumScaleFactor(0.65).accessibilityElement(children:.ignore)
         .accessibilityLabel(lines.joined(separator:" "))
    }
    private func art(_ w: CGFloat) -> some View {
        ZStack { Image(systemName:"cloud.sun.fill").symbolRenderingMode(.multicolor).font(.system(size:w*0.54)) }.frame(width:w,height:w*0.74).accessibilityHidden(true)
    }
    private func slider(_ width:CGFloat) -> some View {
        let travel=width*0.28
        return ZStack(alignment:.leading) {
            HStack {
                Spacer()
                Image(systemName:"chevron.forward.2").padding(.trailing,24)
            }.foregroundStyle(.white.opacity(0.75))
            Button { editing=true } label: {
                HStack(spacing:4) {
                    ForEach(0..<5) { i in
                        Capsule().fill(i==2 ? Color(red:0.941,green:0.769,blue:0.416) : ink).frame(width:4,height:[11,17,23,17,11][i])
                    }
                    Text("Logg inn med Skjold").font(.headline).padding(.leading,4).lineLimit(1).minimumScaleFactor(0.65)
                }.foregroundStyle(ink).frame(width:width-travel-10,height:58).background(.white,in:Capsule())
            }.buttonStyle(.plain).offset(x:slide)
            .simultaneousGesture(DragGesture(minimumDistance:12).onChanged { value in
                slide=min(travel,max(0,value.translation.width))
            }.onEnded { _ in
                if slide>travel*0.65 { editing=true }
                withAnimation(reduce ? nil : .spring()) { slide=0 }
            })
        }.padding(5).frame(width:width).background(.white.opacity(0.18),in:Capsule())
    }
    private var form: some View {
        VStack(alignment:.leading,spacing:20) {
            Button { editing=false;invalid=false } label: { Label("Tilbake",systemImage:"arrow.left") }
            Text("Logg inn med Skjold").font(.largeTitle.bold())
            Text("Skriv inn Skjold-domenet ditt. Godkjenn deretter Torden med koden du får.")
            TextField("Skjold-domene",text:$address)
                .keyboardType(.URL).textContentType(.URL).autocorrectionDisabled().textInputAutocapitalization(.never)
                .padding().background(.white.opacity(0.14),in:RoundedRectangle(cornerRadius:16))
                .submitLabel(.continue).onSubmit(connect)
            if invalid { Text("Bruk et HTTPS-domene eller en IP-adresse med port, uten sti.").bold() }
            Button(action:connect) {
                Text("Fortsett").bold().foregroundStyle(ink).frame(maxWidth:.infinity,minHeight:56).background(.white,in:Capsule())
            }
            Button("Andre måter å komme i gang på",action:other).frame(maxWidth:.infinity,minHeight:44)
        }.onAppear { if address.isEmpty { address=remembered.isEmpty ? SkjoldDeltDomene.les() : remembered } }
    }
    var body: some View {
        GeometryReader { g in
            let w=max(180,min(500,g.size.width-48))
            let size=min(w*0.17,76)
            ScrollView {
                VStack(alignment:.leading,spacing:14) {
                    HStack {
                        Image(systemName:"cloud.bolt.fill").font(.title).foregroundStyle(accent)
                        Text(title).font(.title2.bold())
                        Spacer()
                    }
                    if editing {
                        Spacer()
                        form
                        Spacer()
                    } else {
                        heading(size)
                        Spacer(minLength:0)
                        art(min(w,max(180,(g.size.height-315-size*3.5)/0.74)))
                            .frame(maxWidth:.infinity)
                        Spacer(minLength:0)
                        Button("Andre måter å komme i gang på", action: other)
                            .font(.subheadline.bold()).frame(maxWidth:.infinity,minHeight:44)
                        slider(w)
                        // Demoen har én diskret inngang, nederst på første skjerm.
                        Button("Prøv demo",action:demo).font(.footnote).foregroundStyle(.white.opacity(0.7))
                            .frame(maxWidth:.infinity,minHeight:44)
                    }
                }.frame(width:w).frame(minHeight:max(0,g.size.height-40)).padding(.vertical,20)
                .frame(maxWidth:.infinity)
            }.scrollBounceBehavior(.basedOnSize).scrollDismissesKeyboard(.interactively)
        }.foregroundStyle(.white).tint(.white).preferredColorScheme(.dark)
        .background(RadialGradient(colors:[accent.opacity(0.65),ink],center:UnitPoint(x:0.5,y:0.65),startRadius:0,endRadius:680).background(ink).ignoresSafeArea())
    }
}
