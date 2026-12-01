VAR money = 100
VAR heat = 0
VAR guard_bribed = false
VAR has_pass = false
CONST MAX_HEAT = 5

-> Gate

=== Gate ===
The queue to the border is long.
* [Wait in line]
    You wait for hours.
    -> Window
* {money >= 30} [Pay for a faster lane]
    ~ money -= 30
    -> Window
* [Look for another way]
    -> Alley

=== Window ===
Clerk: "Papers, please."
+ {has_pass} [Show pass]
    -> Inspection
+ [Ask about a pass]
    -> PassOffice
+ [Leave]
    -> Gate

=== PassOffice ===
= ask
Clerk: "A pass costs 50."
+ {money >= 50} [Buy a pass]
    ~ money -= 50
    ~ has_pass = true
    -> Window
+ [Haggle]
    -> haggle
= haggle
Clerk: "Don't waste my time."
~ heat += 1
-> ask

=== Alley ===
A man in a grey coat nods at you.
* [Follow him]
    -> Smuggler
* [Ignore him]
    -> Gate
* [Call the guard]
    ~ heat += 2
    -> Inspection

=== Smuggler ===
Man: "Forty marks and I get you across."
* {money >= 40} [Pay him]
    ~ money -= 40
    -> Crossing
* [Refuse]
    -> Alley

=== Inspection ===
Guard: "Step forward."
{ heat >= MAX_HEAT:
    Guard: "You're coming with me."
    -> Arrested
- else:
    Guard: "Move along."
}
* [Offer a bribe]
    ~ guard_bribed = true
    ~ money -= 20
    -> Crossing
* [Stay calm]
    -> Crossing

=== Crossing ===
You step across the line.
-> END

=== Arrested ===
Cold cell. Colder floor.
-> END
