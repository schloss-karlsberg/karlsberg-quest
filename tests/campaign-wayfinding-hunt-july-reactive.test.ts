import { describe } from 'vitest';
import { cleanUpHuntAfterEach } from './campaign-wayfinding-hunt-fixture';
import { testJulyPatrols } from './campaign-wayfinding-hunt-july-fixture';

describe('campaign markers with the active hunt', () => {
  cleanUpHuntAfterEach();
  testJulyPatrols(['crouches at the growl', 'stops at the growl until the eye closes']);
});
