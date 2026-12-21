import type { MatchPlayer, MatchRecord } from '../db/types.js';

export function buildSeedMatches(): MatchRecord[] {
  const now = new Date().toISOString();

  const indiaPlayers: MatchPlayer[] = [
    { id: 'ind-1', name: 'Rohit Sharma', shortName: 'R Sharma', role: 'BAT', team: 'India' },
    { id: 'ind-2', name: 'Shubman Gill', shortName: 'S Gill', role: 'BAT', team: 'India' },
    { id: 'ind-3', name: 'Virat Kohli', shortName: 'V Kohli', role: 'BAT', team: 'India' },
    { id: 'ind-4', name: 'Suryakumar Yadav', shortName: 'S Yadav', role: 'BAT', team: 'India' },
    { id: 'ind-5', name: 'Rishabh Pant', shortName: 'R Pant', role: 'WK', team: 'India' },
    { id: 'ind-6', name: 'Hardik Pandya', shortName: 'H Pandya', role: 'AR', team: 'India' },
    { id: 'ind-7', name: 'Ravindra Jadeja', shortName: 'R Jadeja', role: 'AR', team: 'India' },
    { id: 'ind-8', name: 'Axar Patel', shortName: 'A Patel', role: 'AR', team: 'India' },
    { id: 'ind-9', name: 'Kuldeep Yadav', shortName: 'K Yadav', role: 'BOWL', team: 'India' },
    { id: 'ind-10', name: 'Jasprit Bumrah', shortName: 'J Bumrah', role: 'BOWL', team: 'India' },
    { id: 'ind-11', name: 'Arshdeep Singh', shortName: 'A Singh', role: 'BOWL', team: 'India' },
  ];

  const ausPlayers: MatchPlayer[] = [
    { id: 'aus-1', name: 'Travis Head', shortName: 'T Head', role: 'BAT', team: 'Australia' },
    { id: 'aus-2', name: 'Mitchell Marsh', shortName: 'M Marsh', role: 'AR', team: 'Australia' },
    { id: 'aus-3', name: 'Steve Smith', shortName: 'S Smith', role: 'BAT', team: 'Australia' },
    { id: 'aus-4', name: 'Glenn Maxwell', shortName: 'G Maxwell', role: 'AR', team: 'Australia' },
    { id: 'aus-5', name: 'Marcus Stoinis', shortName: 'M Stoinis', role: 'AR', team: 'Australia' },
    { id: 'aus-6', name: 'Josh Inglis', shortName: 'J Inglis', role: 'WK', team: 'Australia' },
    { id: 'aus-7', name: 'Tim David', shortName: 'T David', role: 'BAT', team: 'Australia' },
    { id: 'aus-8', name: 'Pat Cummins', shortName: 'P Cummins', role: 'BOWL', team: 'Australia' },
    { id: 'aus-9', name: 'Mitchell Starc', shortName: 'M Starc', role: 'BOWL', team: 'Australia' },
    { id: 'aus-10', name: 'Adam Zampa', shortName: 'A Zampa', role: 'BOWL', team: 'Australia' },
    { id: 'aus-11', name: 'Josh Hazlewood', shortName: 'J Hazlewood', role: 'BOWL', team: 'Australia' },
  ];

  const miPlayers: MatchPlayer[] = [
    { id: 'mi-1', name: 'Ishan Kishan', shortName: 'I Kishan', role: 'WK', team: 'Mumbai Titans' },
    { id: 'mi-2', name: 'Yashasvi Jaiswal', shortName: 'Y Jaiswal', role: 'BAT', team: 'Mumbai Titans' },
    { id: 'mi-3', name: 'Tilak Varma', shortName: 'T Varma', role: 'BAT', team: 'Mumbai Titans' },
    { id: 'mi-4', name: 'Shreyas Iyer', shortName: 'S Iyer', role: 'BAT', team: 'Mumbai Titans' },
    { id: 'mi-5', name: 'Shivam Dube', shortName: 'S Dube', role: 'AR', team: 'Mumbai Titans' },
    { id: 'mi-6', name: 'Rinku Singh', shortName: 'R Singh', role: 'BAT', team: 'Mumbai Titans' },
    { id: 'mi-7', name: 'Washington Sundar', shortName: 'W Sundar', role: 'AR', team: 'Mumbai Titans' },
    { id: 'mi-8', name: 'Deepak Chahar', shortName: 'D Chahar', role: 'BOWL', team: 'Mumbai Titans' },
    { id: 'mi-9', name: 'Ravi Bishnoi', shortName: 'R Bishnoi', role: 'BOWL', team: 'Mumbai Titans' },
    { id: 'mi-10', name: 'Mohammed Siraj', shortName: 'M Siraj', role: 'BOWL', team: 'Mumbai Titans' },
    { id: 'mi-11', name: 'Harshit Rana', shortName: 'H Rana', role: 'BOWL', team: 'Mumbai Titans' },
  ];

  const cskPlayers: MatchPlayer[] = [
    { id: 'csk-1', name: 'Ruturaj Gaikwad', shortName: 'R Gaikwad', role: 'BAT', team: 'Chennai Kings' },
    { id: 'csk-2', name: 'Sai Sudharsan', shortName: 'S Sudharsan', role: 'BAT', team: 'Chennai Kings' },
    { id: 'csk-3', name: 'KL Rahul', shortName: 'KL Rahul', role: 'WK', team: 'Chennai Kings' },
    { id: 'csk-4', name: 'Sanju Samson', shortName: 'S Samson', role: 'BAT', team: 'Chennai Kings' },
    { id: 'csk-5', name: 'Nitish Reddy', shortName: 'N Reddy', role: 'AR', team: 'Chennai Kings' },
    { id: 'csk-6', name: 'Abhishek Sharma', shortName: 'A Sharma', role: 'AR', team: 'Chennai Kings' },
    { id: 'csk-7', name: 'Ravichandran Ashwin', shortName: 'R Ashwin', role: 'AR', team: 'Chennai Kings' },
    { id: 'csk-8', name: 'Varun Chakravarthy', shortName: 'V Chakravarthy', role: 'BOWL', team: 'Chennai Kings' },
    { id: 'csk-9', name: 'T Natarajan', shortName: 'T Natarajan', role: 'BOWL', team: 'Chennai Kings' },
    { id: 'csk-10', name: 'Mohammed Shami', shortName: 'M Shami', role: 'BOWL', team: 'Chennai Kings' },
    { id: 'csk-11', name: 'Bhuvneshwar Kumar', shortName: 'B Kumar', role: 'BOWL', team: 'Chennai Kings' },
  ];

  return [
    {
      id: 'demo',
      title: 'India vs Australia · 3rd T20I (Live Demo)',
      shortTitle: 'IND vs AUS',
      format: 'T20',
      venue: 'Wankhede Stadium, Mumbai',
      totalOvers: 10, // Crisp fast-paced 10-over exhibition T20 so innings summaries trigger every ~2.5 min!
      status: 'live',
      teamA: 'India',
      teamAShort: 'IND',
      teamB: 'Australia',
      teamBShort: 'AUS',
      teamAPlayers: indiaPlayers,
      teamBPlayers: ausPlayers,
      battingFirstTeam: 'India',
      tossSummary: 'India won the toss and elected to bat first',
      currentCycle: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'mumbai-vs-chennai',
      title: 'Mumbai Titans vs Chennai Kings · Classic',
      shortTitle: 'MUM vs CHE',
      format: 'T20',
      venue: 'MA Chidambaram Stadium, Chennai',
      totalOvers: 20,
      status: 'live',
      teamA: 'Mumbai Titans',
      teamAShort: 'MUM',
      teamB: 'Chennai Kings',
      teamBShort: 'CHE',
      teamAPlayers: miPlayers,
      teamBPlayers: cskPlayers,
      battingFirstTeam: 'Mumbai Titans',
      tossSummary: 'Mumbai Titans won the toss and elected to bat first',
      currentCycle: 1,
      createdAt: now,
      updatedAt: now,
    },
  ];
}
