import k3Story from '../content/story/03-kapitel-3.story.json';
import { checkIndoorStoryMarkers } from './campaign-wayfinding-indoor-fixture';

// Preserve all preceding July markers and the full set of door and room starts.
checkIndoorStoryMarkers([[k3Story, '1793-07']], 280_000);
