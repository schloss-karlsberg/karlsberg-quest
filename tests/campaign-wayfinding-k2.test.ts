import quests from '../content/quests/02-kapitel-2.quests.json';
import story from '../content/story/02-kapitel-2.story.json';
import { checkQuestLegs } from './campaign-wayfinding-quest-legs';

checkQuestLegs(quests, story);
