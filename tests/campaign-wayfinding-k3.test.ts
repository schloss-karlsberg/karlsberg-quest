import quests from '../content/quests/03-kapitel-3.quests.json';
import story from '../content/story/03-kapitel-3.story.json';
import { checkQuestLegs } from './campaign-wayfinding-quest-legs';

// Preserve the full July route chain and its alternate starts through the intact palace.
checkQuestLegs(quests, story, 300_000);
