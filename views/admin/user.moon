
import HourlyHits from require "models"

class AdminUser extends require "widgets.page"
  @needs: {"user", "counts"}

  inner_content: =>
    div class: "admin_page_heading", ->
      h1 @user\name_for_display!
      a href: "/admin/home", "Back to overview"
    div class: "admin_grid", ->
      section class: "admin_panel", -> @render_user!
      section class: "admin_panel", -> @render_counts!

  render_user: =>
    h2 "User details"
    element "table", ->
      tr ->
        th scope: "row", "Username"
        td @user.username

      tr ->
        th scope: "row", "Display name"
        td @user.display_name

      tr ->
        th scope: "row", "Email"
        td @user.email

      tr ->
        th scope: "row", "Slug"
        td @user.slug

      tr ->
        th scope: "row", "Last active"
        td @user.last_active_at

      tr ->
        th scope: "row", "Created"
        td @user.created_at

  render_counts: =>
    h2 "Recent hits"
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

