VAR money = 50
VAR reputation = 0
VAR visited_shop = false

=== function add_money(x) ===
~ money += x
~ return money

=== function is_rich() ===
~ return money > 100

-> Street

=== Street ===
# location: market street
You walk down the street. # mood: busy
<- Chatter
+ [Visit the shop]
    -> Shop ->
    You leave the shop.
    -> Street
+ [Sell your watch]
    ~ add_money(30)
    -> Street
+ { is_rich() } [Buy the house]
    -> Ending
* [Walk away] -> Ending
* -> Ending

=== Shop ===
~ visited_shop = true
The shopkeeper nods. # npc: shopkeeper
+ {money >= 10} [Buy bread]
    ~ money -= 10
    ->->
+ [Leave]
    ->->

=== Chatter ===
A busy crowd murmurs.
* [Listen in]
    ~ reputation += 1
    -> DONE

=== Ending ===
{ visited_shop: You remember the shop. }
-> END
