
import HourlyHits from require "models"

class AdminHome extends require "widgets.page"
  @needs: {"users", "songs", "counts"}

  inner_content: =>
    h1 "Administration"
    div class: "admin_grid", ->
      section class: "admin_panel", -> @render_users!
      section class: "admin_panel", -> @render_songs!
      section class: "admin_panel admin_full_row", -> @render_counts!

  render_users: =>
    h2 "Recent users"
    element "table", ->
      thead ->
        tr ->
          th scope: "col", "id"
          th scope: "col", "username"
          th scope: "col", "email"
          th scope: "col", "created_at"

      for user in *@users
        tr ->
          td user.id
          td ->
            a href: @url_for("admin.user", user_id: user.id),
              user.username
          td user.email
          td user.created_at

  render_songs: =>
    h2 "Recent songs"
    element "table", ->
      thead ->
        tr ->
          th scope: "col", "id"
          th scope: "col", "title"
          th scope: "col", "created_at"

      for song in *@songs
        tr ->
          td song.id
          td song.title
          td song.created_at

  render_counts: =>
    h2 "Hit counts"
    element "table", ->
      thead ->
        tr ->
          th scope: "col", "day"
          th scope: "col", "type"
          th scope: "col", "count"

      for tuple in *@counts
        tr ->
          td tuple.date
          td HourlyHits.types[tuple.type]
          td tuple.count

