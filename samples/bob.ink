VAR bob_bribed = false
VAR isFinished = 0

// --- DAY 1 VISITORS ---
=== Bob_Day1 ===
~ isFinished = 0
Bob: "Good morning. I need to pass."
+ [Take Bribe (20 Marks)]
    ~ bob_bribed = true
    ~ isFinished = 1
    -> DONE
+ [Reject]
    ~ isFinished = 1
    -> DONE
