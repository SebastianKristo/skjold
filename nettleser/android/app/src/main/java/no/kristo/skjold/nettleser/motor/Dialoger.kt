package no.kristo.skjold.nettleser.motor

import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoSession.PromptDelegate
import org.mozilla.geckoview.GeckoSession.PromptDelegate.PromptResponse

/**
 * Dialoger fra nettsidene: alert(), confirm(), prompt() og valglister (<select>).
 * Skjermen viser [Dialog] og kaller [Dialog.svar]. Uten dette ville GeckoView avvist dem i stillhet.
 */
class Dialoger(private val vis: (Dialog?) -> Unit) : PromptDelegate {

    sealed class Dialog(val tittel: String, val melding: String) {
        private val resultat = GeckoResult<PromptResponse>()
        internal fun resultat() = resultat
        internal var vedFerdig: () -> Unit = {}
        private var ferdigAllerede = false
        protected fun ferdig(svar: PromptResponse) {
            if (ferdigAllerede) return
            ferdigAllerede = true
            vedFerdig()
            resultat.complete(svar)
        }
        abstract fun avbryt()

        class Varsel(tittel: String, melding: String, private val p: PromptDelegate.AlertPrompt) : Dialog(tittel, melding) {
            override fun avbryt() = ferdig(p.dismiss())
        }

        class Bekreft(tittel: String, melding: String, private val p: PromptDelegate.ButtonPrompt) : Dialog(tittel, melding) {
            fun svar(ja: Boolean) = ferdig(p.confirm(if (ja) PromptDelegate.ButtonPrompt.Type.POSITIVE else PromptDelegate.ButtonPrompt.Type.NEGATIVE))
            override fun avbryt() = ferdig(p.dismiss())
        }

        class Tekst(tittel: String, melding: String, val standard: String, private val p: PromptDelegate.TextPrompt) : Dialog(tittel, melding) {
            fun svar(tekst: String) = ferdig(p.confirm(tekst))
            override fun avbryt() = ferdig(p.dismiss())
        }

        /** Valgliste. `flere` = flervalg. Grupper (optgroup) flates ut. */
        class Valg(
            tittel: String,
            melding: String,
            val valg: List<PromptDelegate.ChoicePrompt.Choice>,
            val flere: Boolean,
            private val p: PromptDelegate.ChoicePrompt,
        ) : Dialog(tittel, melding) {
            fun svar(valgte: List<PromptDelegate.ChoicePrompt.Choice>) =
                ferdig(if (flere) p.confirm(valgte.map { it.id }.toTypedArray()) else p.confirm(valgte.first().id))
            override fun avbryt() = ferdig(p.dismiss())
        }
    }

    private fun apne(d: Dialog): GeckoResult<PromptResponse> {
        d.vedFerdig = { vis(null) }
        vis(d)
        return d.resultat()
    }

    override fun onAlertPrompt(session: GeckoSession, prompt: PromptDelegate.AlertPrompt): GeckoResult<PromptResponse>? =
        apne(Dialog.Varsel(prompt.title ?: "", prompt.message ?: "", prompt))

    override fun onButtonPrompt(session: GeckoSession, prompt: PromptDelegate.ButtonPrompt): GeckoResult<PromptResponse>? =
        apne(Dialog.Bekreft(prompt.title ?: "", prompt.message ?: "", prompt))

    override fun onTextPrompt(session: GeckoSession, prompt: PromptDelegate.TextPrompt): GeckoResult<PromptResponse>? =
        apne(Dialog.Tekst(prompt.title ?: "", prompt.message ?: "", prompt.defaultValue ?: "", prompt))

    override fun onChoicePrompt(session: GeckoSession, prompt: PromptDelegate.ChoicePrompt): GeckoResult<PromptResponse>? {
        fun flat(liste: Array<PromptDelegate.ChoicePrompt.Choice>): List<PromptDelegate.ChoicePrompt.Choice> =
            liste.flatMap { c -> if (c.items != null) flat(c.items!!) else if (c.separator) emptyList() else listOf(c) }
        val valg = flat(prompt.choices)
        if (valg.isEmpty()) return null
        return apne(
            Dialog.Valg(
                prompt.title ?: "", prompt.message ?: "", valg,
                prompt.type == PromptDelegate.ChoicePrompt.Type.MULTIPLE, prompt,
            ),
        )
    }
}
