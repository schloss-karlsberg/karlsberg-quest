import quests from '../content/quests/01-kapitel-1.quests.json';
import story from '../content/story/01-kapitel-1.story.json';
import { checkQuestLegs } from './campaign-wayfinding-quest-legs';

checkQuestLegs(quests, story);
