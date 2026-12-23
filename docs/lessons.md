# What went wrong in real setups

The kit has a fix for each of these. Keep them in mind when you write
`ask.txt`, `create.txt` and the page.

| What went wrong                                             | What fixed it                                                                                        |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Claude explained all the steps before it started            | The steps say: one or two short sentences a message, and no list of what's ahead                     |
| Choices were long questions with typed answers              | Every choice has buttons, with the exact labels written in the steps                                 |
| Claude stopped too often                                    | It's told that asking for setup is the go-ahead for all of it, and which few steps to stop for       |
| The link to add the connector opened the wrong screen       | It goes through the server's own address and redirects, with steps to do it by hand as a backup      |
| Adding the connector didn't always start the sign-in        | Claude always gives a link to connect, and gives it again if it can't see the tools                  |
| New tools didn't show up in the same chat                   | One phrase, "Set up …", picks up in a new chat                                                       |
| Setup could run twice                                       | Claude looks for an existing page first, and finishes only what's missing                            |
| Someone started in an incognito chat, where nothing is kept | Claude notices, and says what to do instead                                                          |
| The Update button took minutes to show up after a release   | The server switches to new code within 15 seconds, and the page never uses a saved answer for this   |
| After an update, Claude asked for a connector link again    | The page had called a connector that the person didn't have. A page only uses ones that everyone has |

Three more for your own part:

- Ask at most four questions, once. Work out the rest, and let people change it
  later.
- If the page has a chat, let it do what Claude can do elsewhere. "I can't do that
  here" is the most frustrating answer it can give. Show Undo after each change.
- Show numbers and buttons. Nobody reads a paragraph on a phone screen.
