VAR money = 100
VAR reputation = 0
VAR bob_bribed = false
CONST MAX_DAYS = 5

-> Intro

=== Intro ===
The border post opens at dawn.
-> Bob_Day1

=== Bob_Day1 ===
Bob: "Good morning. I need to pass."
+ {money >= 20} [Take Bribe (20 Marks)]
    ~ money -= 20
    ~ bob_bribed = true
    -> Evening
+ [Reject]
    ~ reputation += 1
    -> Evening

=== Evening ===
{ bob_bribed:
    You count the extra marks. Guilt creeps in.
- else:
    You sleep well.
}
{ money > 100:
    You feel rich.
}
-> END
