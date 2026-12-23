# 6. Live calls are led by the server

A live conversation needs speech in and speech out with little delay. The browser therefore talks to OpenAI Realtime
directly over WebRTC. Left alone, the voice model would also choose the questions, and the page could rewrite its
instructions.

The server places the call and joins it over a second connection, the sideband. The voice model only talks. After each
reply it reports how solid the reply was through a forced tool call, and `decideNextAction` picks what comes next. The
server saves the reply and the next question together, and scores the interview from that saved transcript afterwards.
Any change to the call's instructions that the server did not make ends the call.

The sideband uses the short-lived key that created the call. OpenAI's guide shows the API key there, but developers
[report a 404](https://community.openai.com/t/ephemeral-keys-trigger-realtime-sideband-404-errors/1396002) with that
combination. If the sideband cannot join, the server places the call again with the API key. No key reaches the browser.

There is no video avatar. It would add another paid stream and more delay, and nothing about it is scored.

The cost is that a live call belongs to one server process, so this needs a long-running Node server rather than
serverless functions, and a restart drops the call. The candidate can reconnect, record answers or type instead, and
keeps every saved answer.
