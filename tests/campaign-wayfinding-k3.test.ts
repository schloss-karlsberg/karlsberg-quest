import quests from '../content/quests/03-kapitel-3.quests.json';
import story from '../content/story/03-kapitel-3.story.json';
import { checkQuestLegs } from './campaign-wayfinding-quest-legs';

checkQuestLegs(quests, story);
