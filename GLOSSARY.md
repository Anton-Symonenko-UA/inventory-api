# Inventory API

The API that one shop's warehouse staff use to manage its inventory.

## Language

**Employee**:
A person who works in the shop's warehouse and can log in to the API.
_Avoid_: User, account, member

**Role**:
An Employee's level of access. Every Employee has exactly one: worker, who may record Movements and view Stock, or admin, who may also manage Employees and Products.
_Avoid_: Permission, group, user type

**Session**:
The period in which one Employee is logged in. It ends when it expires or the Employee logs out.
_Avoid_: Token

**Product**:
A kind of goods that the warehouse keeps, identified by its SKU and counted in one unit of measure.
_Avoid_: Item, article, good

**SKU**:
The code that the shop gives a Product. No two Products share one, but the SKU of a deleted Product can be given to a new one.
_Avoid_: Article number, product code

**Movement**:
A permanent record that a quantity of one Product entered or left the warehouse, and which Employee recorded it. It is either a Receipt or an Issue; a mistake is corrected by an opposite Movement.
_Avoid_: Transaction, operation, stock change

**Receipt**:
A Movement that brings a quantity of a Product into the warehouse.
_Avoid_: Delivery, arrival, income

**Issue**:
A Movement that takes a quantity of a Product out of the warehouse for any reason, such as sale, damage or loss.
_Avoid_: Write-off, expense, shipment

**Stock**:
The quantity of a Product that is in the warehouse now. It is never negative.
_Avoid_: Balance, remainder, inventory

**Low Stock**:
Stock of 5 or less, in the Product's own unit of measure. It means that the Product needs to be reordered, unless the Product is deleted.
_Avoid_: Minimum stock, shortage
