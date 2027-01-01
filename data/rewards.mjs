export const rewards = [
  { points: 25, title: "10% off a future purchase", icon: "discount" },
  { points: 50, title: "15% off a future purchase", icon: "discount" },
  { points: 75, title: "Free Scoop", icon: "scoop" },
  { points: 100, title: "20% off a future purchase", icon: "discount" },
  { points: 125, title: "Free Cookie Sandwich", icon: "cookie" },
  { points: 150, title: "Free Signature Cup", icon: "cup" },
  { points: 175, title: "Free Milkshake", icon: "milkshake" },
].sort((a, b) => a.points - b.points);

export const eligibility = "These are the advertised reward tiers. Clover determines your points, reward eligibility, and redemption.";
export const cloverRewardsUrl = "https://customers.clover.com/start/";
export const rewardsFaq = [
  ["How do I join Sweet Escape Rewards?", "Sign up with your phone number or email at the Sweet Escape register at 1674 Whitten Rd, Suite 106 in Memphis. Joining is free."],
  ["How do I use my 15% website pass?", "Create a new Sweet Escape website account with Google. On your next visit, open Account and show your pass before you pay. The pass is good once in store, separately from Clover offers. No points are needed."],
  ["What can I redeem my points for?", rewards.map(({ points, title }) => `${points} points for ${title}`).join("; ") + `. ${eligibility}`],
  ["How do I check my points?", "Check your balance and available rewards in the Clover app or ask at the register."],
];
