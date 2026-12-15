# LEARNINGS

This is a documentation for all necessary human decisions and learnings while developing the software factory.

| Date          | What happened | Learning      |
| ------------- | ------------- | ------------- |
| 15.12.2026    | The AI used a non secure Node version because I haven't clarified what kind of versions should be used. | Specify always which versions should be used and what kind of versions are not allowed |
| 15.12.2026    | The code was not very understandable and wildly structured | Introduced the clean code and SOLID principles to the project. Therefore I am able to understand the code better because it is better structured. |
| 15.12.2026    | Token cost is pretty high. Currently only Opus 5.5 in high is used. | **TODO:** Check how sub agents only use necessary models with smaller effort and lower token cost to optimize it. |