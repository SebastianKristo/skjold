import SwiftUI

/* ---------------- Skjold Torden: «Forhåndsvis vær» (for utviklere) ---------------- */
// Lar deg bla gjennom alle værtypene MET bruker og se himmelen og animasjonene for hver av dem, med dag, natt eller
// skumring, vindstyrke og nordlys. Ligger i menyen under «For utviklere». Påvirker bare himmelen, ikke tallene.

struct ForhandsvisVaerView: View {
    @Binding var valg: VaerForhandsvisning?
    @Environment(\.dismiss) private var lukk
    @State private var utkast = VaerForhandsvisning()

    private let kol = [GridItem(.adaptive(minimum: 96), spacing: 12)]

    var body: some View {
        ArkRamme(tittel: "Forhåndsvis vær") {
            Text("Velg en værtype for å se himmelen. Tallene i appen er fortsatt været der du er.")
                .font(S.sora(14)).foregroundStyle(T.dempet)

            VStack(alignment: .leading, spacing: 10) {
                Text("Tid på døgnet").font(S.sora(14, .semibold)).foregroundStyle(T.dempet)
                Segmentvalg(tittel: "Tid på døgnet", valg: $utkast.tid, alternativer: [("day", "Dag"), ("night", "Natt"), ("polartwilight", "Skumring")])
                Text("Vind").font(S.sora(14, .semibold)).foregroundStyle(T.dempet).padding(.top, 4)
                Segmentvalg(tittel: "Vind", valg: $utkast.vind, alternativer: [(0.0, "Stille"), (4.0, "Bris"), (10.0, "Frisk"), (18.0, "Kuling")])
                Toggle(isOn: Binding(get: { utkast.kp >= 5 }, set: { utkast.kp = $0 ? 6 : 0 })) {
                    Text("Nordlys (Kp 6, synes om natta)").font(S.sora(15)).foregroundStyle(T.tekst)
                }
                .tint(T.gull)
                .padding(.top, 4)
            }
            .padding(18)
            .seksjon(radius: 24)

            LazyVGrid(columns: kol, spacing: 12) {
                ForEach(Vaertyper.alle.indices, id: \.self) { i in
                    let type = Vaertyper.alle[i]
                    let valgt = valg?.grunn == type.0
                    Button {
                        utkast.grunn = type.0
                        valg = utkast
                        lukk()
                    } label: {
                        VStack(spacing: 6) {
                            VaerSymbol(kode: kode(type.0), storrelse: 40, animert: valgt)
                            Text(type.1).font(S.sora(12, .semibold)).foregroundStyle(T.tekst)
                                .multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.8)
                                .frame(height: 30)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .contentShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .background((valgt ? T.gull.opacity(0.30) : Color.white.opacity(0.07)), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                    .accessibilityLabel(type.1)
                    .accessibilityAddTraits(valgt ? .isSelected : [])
                }
            }

            if valg != nil {
                Button {
                    valg = nil
                    lukk()
                } label: {
                    Text("Vis været der du er").frame(maxWidth: .infinity)
                }
                .glassKnapp()
                .controlSize(.large)
            }
        }
        .onAppear { if let v = valg { utkast = v } }
    }

    private func kode(_ grunn: String) -> String {
        Vaertyper.harTid(grunn) ? "\(grunn)_\(utkast.tid)" : grunn
    }
}

extension VaerForhandsvisning {
    /// Neste eller forrige værtype i lista (pilene i brikken over fanelinja).
    func bladd(_ steg: Int) -> VaerForhandsvisning {
        let alle = Vaertyper.alle
        let i = alle.firstIndex { $0.0 == grunn } ?? 0
        var ny = self
        ny.grunn = alle[(i + steg + alle.count) % alle.count].0
        return ny
    }
}
