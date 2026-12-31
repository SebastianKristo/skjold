import SwiftUI

/// Mappen bruker fargene fra appikonet. Alle lag skaleres med skjermoppløsningen.
struct DriveMappe: View {
    var body: some View {
        ZStack(alignment: .bottom) {
            RoundedRectangle(cornerRadius: 7).fill(Tema.gull)
                .frame(width: 37, height: 22).offset(x: -22, y: -43)
            RoundedRectangle(cornerRadius: 9).fill(Tema.gull.gradient)
                .frame(width: 81, height: 57)
            RoundedRectangle(cornerRadius: 5).fill(Color(red: 0.58, green: 0.62, blue: 1).gradient)
                .frame(width: 62, height: 54).rotationEffect(.degrees(-12)).offset(x: -3, y: -12)
            RoundedRectangle(cornerRadius: 5).fill(.white.gradient)
                .frame(width: 63, height: 55)
                .overlay(alignment: .topLeading) {
                    VStack(alignment: .leading, spacing: 4) {
                        Capsule().frame(width: 25, height: 3)
                        Capsule().frame(width: 42, height: 3)
                    }.foregroundStyle(.black.opacity(0.16)).padding(8)
                }
                .rotationEffect(.degrees(9)).offset(x: 5, y: -14)
                .shadow(color: .black.opacity(0.16), radius: 3)
            RoundedRectangle(cornerRadius: 9)
                .fill(LinearGradient(colors: [Color(red: 1, green: 0.87, blue: 0.55), Tema.gullLys, Tema.gull],
                                     startPoint: .topLeading, endPoint: .bottomTrailing))
                .overlay(RoundedRectangle(cornerRadius: 9).strokeBorder(.white.opacity(0.32)))
                .overlay {
                    Image(systemName: "shield.lefthalf.filled")
                        .font(.system(size: 23, weight: .medium))
                        .foregroundStyle(.black.opacity(0.39))
                }
                .frame(width: 86, height: 47)
                .shadow(color: .black.opacity(0.2), radius: 3, y: -1)
        }
        .frame(width: 94, height: 76, alignment: .bottom)
        .shadow(color: .black.opacity(0.25), radius: 10, y: 6)
        .accessibilityHidden(true)
    }
}

struct Felt: View {
    let ikon: String
    let tittel: String
    let hint: String
    @Binding var tekst: String
    var hemmelig = false
    @State private var synlig = false
    @FocusState private var fokus: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(tittel).font(.sora(12, .semibold)).foregroundStyle(.white.opacity(0.85))
                .accessibilityHidden(true)
            HStack(spacing: 10) {
                Image(systemName: ikon)
                    .foregroundStyle(fokus ? Tema.gullLys : Tema.dempet)
                    .frame(width: 18).accessibilityHidden(true)
                Group {
                    if hemmelig && !synlig {
                        SecureField(tittel, text: $tekst, prompt: Text(hint).foregroundColor(Tema.dempet))
                            .textContentType(.password)
                    } else {
                        TextField(tittel, text: $tekst, prompt: Text(hint).foregroundColor(Tema.dempet))
                            .textContentType(hemmelig ? .password : (ikon == "person" ? .username : .URL))
                    }
                }
                .focused($fokus)
                .textFieldStyle(.plain)
                .autocorrectionDisabled()
                .font(.sora(13))
                if hemmelig {
                    Button {
                        synlig.toggle()
                        DispatchQueue.main.async { fokus = true }
                    } label: {
                        Image(systemName: synlig ? "eye.slash" : "eye").frame(width: 26, height: 32)
                    }
                    .buttonStyle(.plain)
                    .foregroundStyle(Tema.dempet)
                    .accessibilityLabel(synlig ? "Skjul passord" : "Vis passord")
                }
            }
            .padding(.horizontal, 12)
            .frame(height: 42)
            .background(.white.opacity(0.055), in: RoundedRectangle(cornerRadius: 11))
            .overlay(RoundedRectangle(cornerRadius: 11).strokeBorder(fokus ? Tema.gullLys : Tema.kant, lineWidth: fokus ? 1.5 : 1))
        }
    }
}

struct Innloggingsknapp: ButtonStyle {
    let primær: Bool
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.sora(13, .semibold))
            .foregroundStyle(primær ? Tema.bakgrunn : Tema.tekst)
            .frame(maxWidth: .infinity).frame(height: 43)
            .background(primær ? Tema.gullLys : .white.opacity(0.065), in: RoundedRectangle(cornerRadius: 11))
            .overlay(RoundedRectangle(cornerRadius: 11).strokeBorder(.white.opacity(0.14)))
            .contentShape(Rectangle())
            .opacity(configuration.isPressed ? 0.8 : 1)
            .modifier(Trykkrymp(trykket: configuration.isPressed, skala: 0.985))
    }
}
