/**
 * The IndexNow key, on its own so the edge middleware can serve the key file
 * without pulling lib/indexnow's database code into its bundle.
 *
 * Public by design: anyone can read it at /<key>.txt on any of our hosts. All
 * it proves to Bing is that whoever pings for a host also serves that host.
 * See lib/indexnow.ts.
 */
export const INDEXNOW_KEY = 'b34115547229daf842c43fddb91b894e'
export const INDEXNOW_KEY_PATH = `/${INDEXNOW_KEY}.txt`
