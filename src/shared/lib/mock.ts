/**
 * Opened with `?asgm=mock`, as every test and audit does: Assistant GM answers from the mock and nothing is sent out.
 * The live question battery (scripts/asgm-eval) runs in Node, which has no address.
 */
export const isMock = () => new URLSearchParams(globalThis.location?.search).get('asgm') === 'mock'
