import tourStory from '../content/story/00-tour.story.json';
import k1Story from '../content/story/01-kapitel-1.story.json';
import k2Story from '../content/story/02-kapitel-2.story.json';
import k4Story from '../content/story/04-kapitel-4.story.json';
import { checkIndoorStoryMarkers } from './campaign-wayfinding-indoor-fixture';

// Keep all the preceding markers and room starts, including the full intact 1789 route.
checkIndoorStoryMarkers([
  [tourStory, 'today'], [k1Story, '1789'], [k2Story, '1793-02'], [k4Story, '1796'],
], 130_000);
