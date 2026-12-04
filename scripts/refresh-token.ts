/** Manual token refresh. The weekly workflow calls the route instead. */
import { refreshToken } from '../src/lib/ig/token';

const result = await refreshToken({ force: process.argv.includes('--force') });
console.log(result);
process.exit(0);
