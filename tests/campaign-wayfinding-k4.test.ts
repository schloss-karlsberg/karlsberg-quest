import quests from '../content/quests/04-kapitel-4.quests.json';
import story from '../content/story/04-kapitel-4.story.json';
import { checkQuestLegs } from './campaign-wayfinding-quest-legs';

checkQuestLegs(quests, story);
