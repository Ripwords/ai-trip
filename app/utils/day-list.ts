/** "Day 3", "Days 3 and 4", "Days 1, 3 and 5". */
export function dayList(numbers: number[]): string {
  if (numbers.length === 1) return `Day ${numbers[0]}`
  return `Days ${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}`
}
