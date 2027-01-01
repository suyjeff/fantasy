/** An error whose message is for whoever is reading. Anything else thrown is an address, a status or a slip of ours, and the iPhone says something plainer. */
export class SaidError extends Error {
  readonly said: boolean
  constructor(message: string, said = true) {
    super(message)
    this.said = said
  }
}
