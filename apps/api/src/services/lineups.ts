const KNOWN_BATTERS: Record<string, string[]> = {
  India: ["R. Sharma", "V. Kohli", "S. Yadav", "H. Pandya", "R. Pant", "R. Jadeja", "A. Patel", "J. Bumrah", "M. Siraj", "K. Yadav", "A. Singh"],
  Australia: ["T. Head", "M. Marsh", "G. Maxwell", "M. Stoinis", "T. David", "P. Cummins", "M. Starc", "J. Hazlewood", "A. Zampa", "J. Inglis", "N. Lyon"],
};

const KNOWN_BOWLERS: Record<string, string[]> = {
  India: ["J. Bumrah", "A. Singh", "M. Siraj", "K. Yadav", "H. Pandya"],
  Australia: ["P. Cummins", "M. Starc", "J. Hazlewood", "A. Zampa", "G. Maxwell"],
};

export function getBattingOrder(teamName: string): string[] {
  return KNOWN_BATTERS[teamName] ??
    Array.from({ length: 11 }, (_, index) => `${teamName} Batter ${index + 1}`);
}

export function getBowlingOrder(teamName: string): string[] {
  return KNOWN_BOWLERS[teamName] ??
    Array.from({ length: 5 }, (_, index) => `${teamName} Bowler ${index + 1}`);
}
