# Count Proficiency

The Omega II count works as follows: while playing blackjack, you 
keep track of two numbers in your head
    * the number of cards played so far in the shoe
    * the Omega II count, which updates (starting at 0) based on the
cards seen so far, and the following table

| 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9  | 10 | A |
| - | - | - | - | - | - | - | -- | -- | - |
| 1 | 1 | 2 | 2 | 2 | 1 | 0 | -1 | -2 | 0 |

From those two numbers you calculate the true count,

    t = (omega II count)/(decks remaining in shoe)

For shoes with one or two decks, round the decks-remaining number to the
nearest quarter.  For shoes with more decks than that, round to the nearest half.

you can take out an actual deck of cards and go through them as
fast as you can, two at a time.  If the count is not zero at the end,
you fucked up somewhere (you will).  The book recommends aiming for a
time of 35 seconds to get through the whole deck, error-free (I can't
do that yet.)

