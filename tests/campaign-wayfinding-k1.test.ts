import quests from '../content/quests/01-kapitel-1.quests.json';
import story from '../content/story/01-kapitel-1.story.json';
import { checkQuestLegs } from './campaign-wayfinding-quest-legs';

// Preserve the full Karlslust chapter route chain, including alternate room starts.
checkQuestLegs(quests, story, 300_000);
