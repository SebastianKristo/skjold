// Skjold Huske · feil med HTTP-status (svaret blir {error} med statusen).
export class HttpFeil extends Error { constructor(status, melding, ekstra = {}) { super(melding); this.status = status; Object.assign(this, ekstra); } }
