class PropertyValue < ApplicationRecord
  SOURCES = %w[instance type].freeze

  belongs_to :element

  validates :source, inclusion: { in: SOURCES }
end
